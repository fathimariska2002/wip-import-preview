
from collections import Counter
from io import BytesIO

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill


REQUIRED_HEADERS = {
    "batch id": "Batch ID",
    "production order": "Production Order",
    "batch weight (kg)": "Batch Weight (kg)",
}


class WorkbookValidationError(Exception):
    """Raised when the workbook structure is invalid."""


def normalize(value):
    """Normalize worksheet names, headers, and identifiers."""
    if not isinstance(value, str):
        return ""
    return value.strip().casefold()


def is_blank(value):
    """Check whether a mapped Excel cell is blank."""
    return value is None or (
        isinstance(value, str) and not value.strip()
    )


def get_header_positions(worksheet):
    """Find the positions of the required headers."""
    header_positions = {
        header: [] for header in REQUIRED_HEADERS
    }

    for column_index, cell in enumerate(
        worksheet[1], start=1
    ):
        normalized_header = normalize(cell.value)

        if normalized_header in header_positions:
            header_positions[normalized_header].append(
                column_index
            )

    missing = [
        REQUIRED_HEADERS[key]
        for key, positions in header_positions.items()
        if len(positions) == 0
    ]

    duplicated = [
        REQUIRED_HEADERS[key]
        for key, positions in header_positions.items()
        if len(positions) > 1
    ]

    if missing or duplicated:
        messages = []

        if missing:
            messages.append(
                "Missing required column(s): "
                + ", ".join(missing) + "."
            )

        if duplicated:
            messages.append(
                "Duplicated required column(s): "
                + ", ".join(duplicated) + "."
            )

        raise WorkbookValidationError(" ".join(messages))

    return {
        key: positions[0]
        for key, positions in header_positions.items()
    }


def find_wip_worksheet(workbook):
    """Find the WIP worksheet, ignoring letter case and spaces."""
    return next(
        (
            sheet
            for sheet in workbook.worksheets
            if normalize(sheet.title) == "wip"
        ),
        None,
    )


def validate_workbook(file_content: bytes) -> dict:
    """Read and validate a WIP Excel workbook."""

    try:
        workbook = load_workbook(
            BytesIO(file_content),
            read_only=True,
            data_only=False,
        )
    except Exception as exc:
        raise WorkbookValidationError(
            "The uploaded file is not a readable .xlsx workbook."
        ) from exc

    try:
        worksheet = find_wip_worksheet(workbook)

        if worksheet is None:
            raise WorkbookValidationError(
                "The workbook does not contain a WIP worksheet."
            )

        columns = get_header_positions(worksheet)

        # Count normalized identifiers to detect duplicates.
        batch_id_counts = Counter()
        production_order_counts = Counter()

        for row_number in range(2, worksheet.max_row + 1):
            batch_id_value = worksheet.cell(
                row_number, columns["batch id"]
            ).value

            production_order_value = worksheet.cell(
                row_number, columns["production order"]
            ).value

            if (
                isinstance(batch_id_value, str)
                and not is_blank(batch_id_value)
            ):
                batch_id_counts[normalize(batch_id_value)] += 1

            if (
                isinstance(production_order_value, str)
                and not is_blank(production_order_value)
            ):
                production_order_counts[
                    normalize(production_order_value)
                ] += 1

        valid_rows = []
        row_errors = []
        auto_corrections = []
        total_rows = 0

        for row_number in range(2, worksheet.max_row + 1):
            batch_id = worksheet.cell(
                row_number, columns["batch id"]
            ).value

            production_order = worksheet.cell(
                row_number, columns["production order"]
            ).value

            batch_weight = worksheet.cell(
                row_number, columns["batch weight (kg)"]
            ).value

            if all(
                is_blank(value)
                for value in (
                    batch_id,
                    production_order,
                    batch_weight,
                )
            ):
                continue

            total_rows += 1
            current_errors = []

            # Validate Batch ID.
            if is_blank(batch_id):
                current_errors.append({
                    "rowNumber": row_number,
                    "column": "Batch ID",
                    "message": "Batch ID is required.",
                })

            elif not isinstance(batch_id, str):
                current_errors.append({
                    "rowNumber": row_number,
                    "column": "Batch ID",
                    "message": (
                        "Batch ID must be stored as text in Excel."
                    ),
                })

            else:
                cleaned = batch_id.strip()

                if cleaned != batch_id:
                    auto_corrections.append({
                        "id": f"{row_number}:batchId",
                        "rowNumber": row_number,
                        "column": "Batch ID",
                        "originalValue": batch_id,
                        "suggestedValue": cleaned,
                        "message": (
                            "Remove unnecessary leading or trailing spaces."
                        ),
                    })

                batch_id = cleaned

                # Detect duplicate Batch IDs.
                if batch_id_counts[normalize(batch_id)] > 1:
                    current_errors.append({
                        "rowNumber": row_number,
                        "column": "Batch ID",
                        "message": (
                            f"Duplicate Batch ID '{batch_id}' found. "
                            "Each Batch ID must be unique."
                        ),
                    })

            # Validate Production Order.
            if is_blank(production_order):
                current_errors.append({
                    "rowNumber": row_number,
                    "column": "Production Order",
                    "message": "Production order is required.",
                })

            elif not isinstance(production_order, str):
                current_errors.append({
                    "rowNumber": row_number,
                    "column": "Production Order",
                    "message": (
                        "Production order must be stored as text in Excel."
                    ),
                })

            else:
                cleaned = production_order.strip()

                if cleaned != production_order:
                    auto_corrections.append({
                        "id": f"{row_number}:productionOrder",
                        "rowNumber": row_number,
                        "column": "Production Order",
                        "originalValue": production_order,
                        "suggestedValue": cleaned,
                        "message": (
                            "Remove unnecessary leading or trailing spaces."
                        ),
                    })

                production_order = cleaned

                # Detect duplicate Production Orders.
                if (
                    production_order_counts[
                        normalize(production_order)
                    ] > 1
                ):
                    current_errors.append({
                        "rowNumber": row_number,
                        "column": "Production Order",
                        "message": (
                            f"Duplicate Production Order "
                            f"'{production_order}' found. "
                            "Each Production Order must be unique."
                        ),
                    })

            # Validate Batch Weight.
            if is_blank(batch_weight):
                current_errors.append({
                    "rowNumber": row_number,
                    "column": "Batch Weight (kg)",
                    "message": "Batch weight is required.",
                })

            elif isinstance(batch_weight, bool) or not isinstance(
                batch_weight, (int, float)
            ):
                current_errors.append({
                    "rowNumber": row_number,
                    "column": "Batch Weight (kg)",
                    "message": "Batch weight must be a number.",
                })

            elif batch_weight <= 0:
                current_errors.append({
                    "rowNumber": row_number,
                    "column": "Batch Weight (kg)",
                    "message": (
                        "Batch weight must be greater than zero."
                    ),
                })

            if current_errors:
                row_errors.extend(current_errors)

            else:
                valid_rows.append({
                    "rowNumber": row_number,
                    "batchId": batch_id,
                    "productionOrder": production_order,
                    "batchWeightKg": batch_weight,
                })

        invalid_rows = total_rows - len(valid_rows)

        return {
            "summary": {
                "totalRows": total_rows,
                "validRows": len(valid_rows),
                "invalidRows": invalid_rows,
            },
            "validRows": valid_rows,
            "rowErrors": row_errors,
            "autoCorrections": auto_corrections,
        }

    finally:
        workbook.close()


def generate_error_report(file_content: bytes) -> bytes:
    """Generate an Excel report containing all validation issues."""

    validation_result = validate_workbook(file_content)

    try:
        source_workbook = load_workbook(
            BytesIO(file_content),
            read_only=True,
            data_only=False,
        )
    except Exception as exc:
        raise WorkbookValidationError(
            "The uploaded file could not be opened to generate the report."
        ) from exc

    try:
        source_sheet = find_wip_worksheet(source_workbook)

        if source_sheet is None:
            raise WorkbookValidationError(
                "The workbook does not contain a WIP worksheet."
            )

        columns = get_header_positions(source_sheet)

        column_positions = {
            "Batch ID": columns["batch id"],
            "Production Order": columns["production order"],
            "Batch Weight (kg)": columns["batch weight (kg)"],
        }

        corrections = {
            (item["rowNumber"], item["column"]): item
            for item in validation_result["autoCorrections"]
        }

        report_workbook = Workbook()
        report_sheet = report_workbook.active
        report_sheet.title = "Error Report"

        headers = [
            "Excel Row Number",
            "Column Name",
            "Original Value",
            "Error Description",
            "Suggested Correction",
        ]

        report_sheet.append(headers)

        for error in validation_result["rowErrors"]:
            row_number = error["rowNumber"]
            column_name = error["column"]

            original_value = source_sheet.cell(
                row=row_number,
                column=column_positions[column_name],
            ).value

            correction = corrections.get(
                (row_number, column_name)
            )

            suggested_value = (
                correction["suggestedValue"]
                if correction
                else "Not available"
            )

            report_sheet.append([
                row_number,
                column_name,
                original_value,
                error["message"],
                suggested_value,
            ])

        # Format the report header.
        header_fill = PatternFill(
            fill_type="solid",
            fgColor="142B50",
        )

        for cell in report_sheet[1]:
            cell.font = Font(
                bold=True,
                color="FFFFFF",
            )
            cell.fill = header_fill
            cell.alignment = Alignment(
                horizontal="center",
                vertical="center",
            )

        # Format report data.
        for row in report_sheet.iter_rows(min_row=2):
            for cell in row:
                cell.alignment = Alignment(
                    vertical="center",
                    wrap_text=True,
                )

        # Set readable column widths.
        column_widths = {
            "A": 18,
            "B": 24,
            "C": 24,
            "D": 48,
            "E": 28,
        }

        for column, width in column_widths.items():
            report_sheet.column_dimensions[column].width = width

        report_sheet.freeze_panes = "A2"
        report_sheet.auto_filter.ref = report_sheet.dimensions
        report_sheet.row_dimensions[1].height = 30

        output = BytesIO()
        report_workbook.save(output)

        return output.getvalue()

    finally:
        source_workbook.close()


def apply_workbook_corrections(
    file_content: bytes,
    selected_ids: list[str],
) -> bytes:
    """Apply only recognized whitespace corrections to a copy."""

    if not selected_ids:
        raise WorkbookValidationError(
            "Please select at least one correction."
        )

    validation_result = validate_workbook(file_content)

    available_corrections = {
        item["id"]: item
        for item in validation_result["autoCorrections"]
    }

    if len(set(selected_ids)) != len(selected_ids):
        raise WorkbookValidationError(
            "Duplicate correction selections were provided."
        )

    unknown_ids = [
        correction_id
        for correction_id in selected_ids
        if correction_id not in available_corrections
    ]

    if unknown_ids:
        raise WorkbookValidationError(
            "One or more selected corrections are not valid."
        )

    try:
        workbook = load_workbook(
            BytesIO(file_content),
            read_only=False,
            data_only=False,
        )
    except Exception as exc:
        raise WorkbookValidationError(
            "The uploaded file could not be opened for correction."
        ) from exc

    try:
        worksheet = find_wip_worksheet(workbook)

        if worksheet is None:
            raise WorkbookValidationError(
                "The workbook does not contain a WIP worksheet."
            )

        columns = get_header_positions(worksheet)

        column_by_id = {
            "batchId": columns["batch id"],
            "productionOrder": columns["production order"],
        }

        for correction_id in selected_ids:
            correction = available_corrections[correction_id]

            if correction_id.endswith(":batchId"):
                field = "batchId"

            elif correction_id.endswith(":productionOrder"):
                field = "productionOrder"

            else:
                raise WorkbookValidationError(
                    "An unsupported correction was selected."
                )

            cell = worksheet.cell(
                row=correction["rowNumber"],
                column=column_by_id[field],
            )

            if cell.value != correction["originalValue"]:
                raise WorkbookValidationError(
                    "The workbook changed after the preview. "
                    "Please upload it again."
                )

            cell.value = correction["suggestedValue"]

        output = BytesIO()
        workbook.save(output)

        return output.getvalue()

    finally:
        workbook.close()
