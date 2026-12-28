import os
from io import BytesIO

from fastapi import FastAPI, File, Form, UploadFile, Depends, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment

from sqlalchemy import select, desc
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError

from app.database import get_db
from app.models import Admin, ValidationHistory, ValidationError, ActivityLog

from app.wip_validator import (
    WorkbookValidationError,
    apply_workbook_corrections,
    generate_error_report,
    validate_workbook,
)
from app.auth import get_current_admin, router as auth_router


FRONTEND_ORIGIN = os.getenv(
    "FRONTEND_ORIGIN",
    "http://localhost:3000",
)

app = FastAPI(
    title="TexTune WIP Import Preview API",
    version="0.5.0",
)
app.include_router(auth_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


EXCEL_MEDIA_TYPE = (
    "application/vnd.openxmlformats-officedocument."
    "spreadsheetml.sheet"
)


# ---------------------------------------------------------
# HELPER FUNCTIONS
# ---------------------------------------------------------

def validate_uploaded_file(file: UploadFile | None):
    """Check that an uploaded file is a valid .xlsx upload."""

    if file is None:
        return "Please upload an Excel workbook."

    if not file.filename or not file.filename.lower().endswith(".xlsx"):
        return "Please upload a valid .xlsx file."

    return None


def save_validation_history(
    db: Session,
    file_name: str,
    result: dict,
    admin_id: int,
):
    """Save a successful workbook validation to PostgreSQL."""

    summary = result["summary"]

    total_rows = summary["totalRows"]
    valid_rows = summary["validRows"]
    invalid_rows = summary["invalidRows"]

    success_rate = (
        (valid_rows / total_rows) * 100
        if total_rows > 0
        else 0.0
    )

    history = ValidationHistory(
        admin_id=admin_id,
        file_name=file_name,
        total_rows=total_rows,
        valid_rows=valid_rows,
        invalid_rows=invalid_rows,
        success_rate=round(success_rate, 2),
        status="completed",
    )

    db.add(history)

    # Generate the validation ID before adding related errors.
    db.flush()

    corrections = {
        (item["rowNumber"], item["column"]): item
        for item in result.get("autoCorrections", [])
    }

    for error in result.get("rowErrors", []):
        correction = corrections.get(
            (error["rowNumber"], error["column"])
        )

        validation_error = ValidationError(
            validation_id=history.id,
            row_number=error["rowNumber"],
            column_name=error["column"],
            error_message=error["message"],
            original_value=(
                str(correction["originalValue"])
                if correction
                else None
            ),
            suggested_correction=(
                str(correction["suggestedValue"])
                if correction
                else None
            ),
        )

        db.add(validation_error)

    activity = ActivityLog(
        admin_id=admin_id,
        action="Workbook Validated",
        description=(
            f"Validated {file_name}: "
            f"{total_rows} total rows, "
            f"{valid_rows} valid rows, "
            f"{invalid_rows} invalid rows."
        ),
    )

    db.add(activity)

    db.commit()
    db.refresh(history)

    return history


def generate_valid_records_export(file_content: bytes) -> bytes:
    """Create an Excel workbook containing only valid WIP records."""

    result = validate_workbook(file_content)
    valid_rows = result.get("validRows", [])

    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Valid Records"

    headers = [
        "Batch ID",
        "Production Order",
        "Batch Weight (kg)",
    ]

    worksheet.append(headers)

    for row in valid_rows:
        worksheet.append([
            row["batchId"],
            row["productionOrder"],
            row["batchWeightKg"],
        ])

    header_fill = PatternFill(
        fill_type="solid",
        fgColor="142B50",
    )

    for cell in worksheet[1]:
        cell.fill = header_fill
        cell.font = Font(
            bold=True,
            color="FFFFFF",
        )
        cell.alignment = Alignment(
            horizontal="center",
            vertical="center",
        )

    column_widths = {
        "A": 20,
        "B": 25,
        "C": 22,
    }

    for column, width in column_widths.items():
        worksheet.column_dimensions[column].width = width

    worksheet.freeze_panes = "A2"
    worksheet.auto_filter.ref = worksheet.dimensions

    output = BytesIO()
    workbook.save(output)
    output.seek(0)

    return output.getvalue()


# ---------------------------------------------------------
# HEALTH CHECK
# ---------------------------------------------------------

@app.get("/api/health")
def health() -> dict:
    """Liveness check used by the frontend."""
    return {"status": "ok"}


# ---------------------------------------------------------
# WIP VALIDATION PREVIEW
# ---------------------------------------------------------

@app.post("/api/wip-import/preview")
async def preview_wip_import(
    file: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
    admin: Admin = Depends(get_current_admin),
):
    """Validate an uploaded workbook and save its history."""

    error = validate_uploaded_file(file)

    if error:
        return JSONResponse(
            status_code=400,
            content={"message": error},
        )

    try:
        file_content = await file.read()

        if not file_content:
            return JSONResponse(
                status_code=400,
                content={"message": "The uploaded file is empty."},
            )

        result = validate_workbook(file_content)

        # Save validation history and errors in PostgreSQL.
        save_validation_history(
            db=db,
            file_name=file.filename,
            result=result,
            admin_id=admin.id,
        )

        return JSONResponse(
            status_code=200,
            content=result,
        )

    except WorkbookValidationError as exc:
        return JSONResponse(
            status_code=400,
            content={"message": str(exc)},
        )

    except SQLAlchemyError:
        db.rollback()

        return JSONResponse(
            status_code=500,
            content={
                "message": (
                    "Validation completed, but its history "
                    "could not be saved to the database."
                )
            },
        )

    finally:
        await file.close()


# ---------------------------------------------------------
# VALIDATION HISTORY
# ---------------------------------------------------------

@app.get("/api/wip-import/history")
def get_validation_history(
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    admin: Admin = Depends(get_current_admin),
):
    """Return recent validation history."""

    records = db.scalars(
        select(ValidationHistory)
        .where(ValidationHistory.admin_id == admin.id)
        .order_by(desc(ValidationHistory.created_at))
        .limit(limit)
    ).all()

    return {
        "total": len(records),
        "history": [
            {
                "id": record.id,
                "fileName": record.file_name,
                "totalRows": record.total_rows,
                "validRows": record.valid_rows,
                "invalidRows": record.invalid_rows,
                "successRate": record.success_rate,
                "status": record.status,
                "createdAt": record.created_at.isoformat(),
            }
            for record in records
        ],
    }


@app.get("/api/wip-import/history/{validation_id}")
def get_validation_details(
    validation_id: int,
    db: Session = Depends(get_db),
    admin: Admin = Depends(get_current_admin),
):
    """Return the details and errors of a previous validation."""

    record = db.get(ValidationHistory, validation_id)

    if record is None or record.admin_id != admin.id:
        return JSONResponse(
            status_code=404,
            content={"message": "Validation record not found."},
        )

    return {
        "id": record.id,
        "fileName": record.file_name,
        "totalRows": record.total_rows,
        "validRows": record.valid_rows,
        "invalidRows": record.invalid_rows,
        "successRate": record.success_rate,
        "status": record.status,
        "createdAt": record.created_at.isoformat(),
        "errors": [
            {
                "id": error.id,
                "rowNumber": error.row_number,
                "column": error.column_name,
                "message": error.error_message,
                "originalValue": error.original_value,
                "suggestedCorrection": error.suggested_correction,
            }
            for error in record.errors
        ],
    }


# ---------------------------------------------------------
# RECENT ACTIVITY
# ---------------------------------------------------------

@app.get("/api/wip-import/activity")
def get_recent_activity(
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    admin: Admin = Depends(get_current_admin),
):
    """Return recent application activities."""

    activities = db.scalars(
        select(ActivityLog)
        .where(ActivityLog.admin_id == admin.id)
        .order_by(desc(ActivityLog.created_at))
        .limit(limit)
    ).all()

    return {
        "total": len(activities),
        "activities": [
            {
                "id": activity.id,
                "action": activity.action,
                "description": activity.description,
                "createdAt": activity.created_at.isoformat(),
            }
            for activity in activities
        ],
    }


# ---------------------------------------------------------
# AUTO-CORRECTION
# ---------------------------------------------------------

@app.post("/api/wip-import/correct")
async def correct_wip_import(
    file: UploadFile | None = File(default=None),
    correction_ids: list[str] = Form(default=[]),
):
    """Apply selected safe corrections and return a new workbook."""

    error = validate_uploaded_file(file)

    if error:
        return JSONResponse(
            status_code=400,
            content={"message": error},
        )

    try:
        file_content = await file.read()

        if not file_content:
            return JSONResponse(
                status_code=400,
                content={"message": "The uploaded file is empty."},
            )

        corrected_content = apply_workbook_corrections(
            file_content,
            correction_ids,
        )

        return StreamingResponse(
            BytesIO(corrected_content),
            media_type=EXCEL_MEDIA_TYPE,
            headers={
                "Content-Disposition": (
                    'attachment; filename="wip_corrected.xlsx"'
                )
            },
        )

    except WorkbookValidationError as exc:
        return JSONResponse(
            status_code=400,
            content={"message": str(exc)},
        )

    finally:
        await file.close()


# ---------------------------------------------------------
# ERROR REPORT DOWNLOAD
# ---------------------------------------------------------

@app.post("/api/wip-import/error-report")
async def download_error_report(
    file: UploadFile | None = File(default=None),
):
    """Generate and download an Excel validation error report."""

    error = validate_uploaded_file(file)

    if error:
        return JSONResponse(
            status_code=400,
            content={"message": error},
        )

    try:
        file_content = await file.read()

        if not file_content:
            return JSONResponse(
                status_code=400,
                content={"message": "The uploaded file is empty."},
            )

        report_content = generate_error_report(file_content)

        return StreamingResponse(
            BytesIO(report_content),
            media_type=EXCEL_MEDIA_TYPE,
            headers={
                "Content-Disposition": (
                    'attachment; filename="wip_error_report.xlsx"'
                )
            },
        )

    except WorkbookValidationError as exc:
        return JSONResponse(
            status_code=400,
            content={"message": str(exc)},
        )

    finally:
        await file.close()


# ---------------------------------------------------------
# EXPORT VALID RECORDS
# ---------------------------------------------------------

@app.post("/api/wip-import/export-valid")
async def export_valid_records(
    file: UploadFile | None = File(default=None),
):
    """Export only valid WIP records to an Excel workbook."""

    error = validate_uploaded_file(file)

    if error:
        return JSONResponse(
            status_code=400,
            content={"message": error},
        )

    try:
        file_content = await file.read()

        if not file_content:
            return JSONResponse(
                status_code=400,
                content={"message": "The uploaded file is empty."},
            )

        export_content = generate_valid_records_export(file_content)

        return StreamingResponse(
            BytesIO(export_content),
            media_type=EXCEL_MEDIA_TYPE,
            headers={
                "Content-Disposition": (
                    'attachment; filename="wip_valid_records.xlsx"'
                )
            },
        )

    except WorkbookValidationError as exc:
        return JSONResponse(
            status_code=400,
            content={"message": str(exc)},
        )

    finally:
        await file.close()
