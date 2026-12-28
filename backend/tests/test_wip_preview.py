
from io import BytesIO

from fastapi.testclient import TestClient
from openpyxl import Workbook

from app.main import app
from app.auth import get_current_admin
from app.models import Admin

app.dependency_overrides[get_current_admin] = lambda: Admin(id=1, is_active=True)

client = TestClient(app)


def create_workbook(headers, rows=None, sheet_name="WIP"):
    """Create an in-memory Excel workbook for testing."""
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = sheet_name

    worksheet.append(headers)

    for row in rows or []:
        worksheet.append(row)

    file_buffer = BytesIO()
    workbook.save(file_buffer)
    workbook.close()

    return file_buffer.getvalue()


HEADERS = [
    "Batch ID",
    "Production Order",
    "Batch Weight (kg)",
]


def upload_workbook(content, filename="test.xlsx"):
    return client.post(
        "/api/wip-import/preview",
        files={
            "file": (
                filename,
                content,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )


def test_valid_workbook_returns_valid_rows():
    content = create_workbook(
        HEADERS,
        [
            ["000123", "000045", 125.5],
            ["000124", "000046", 250],
        ],
    )

    response = upload_workbook(content)

    assert response.status_code == 200

    data = response.json()

    assert data["summary"] == {
        "totalRows": 2,
        "validRows": 2,
        "invalidRows": 0,
    }

    assert data["validRows"][0]["batchId"] == "000123"
    assert data["validRows"][0]["rowNumber"] == 2
    assert data["rowErrors"] == []


def test_mixed_workbook_returns_correct_errors():
    content = create_workbook(
        HEADERS,
        [
            ["000123", "000045", 125.5],
            [None, None, None],
            ["000124", None, 250],
            ["000125", "000047", 0],
        ],
    )

    response = upload_workbook(content)

    assert response.status_code == 200

    data = response.json()

    assert data["summary"] == {
        "totalRows": 3,
        "validRows": 1,
        "invalidRows": 2,
    }

    assert [error["rowNumber"] for error in data["rowErrors"]] == [
        4, 5
    ]


def test_missing_header_returns_400():
    content = create_workbook(
        ["Batch ID", "Production Order"],
        [["000123", "000045"]],
    )

    response = upload_workbook(content)

    assert response.status_code == 400
    assert "Batch Weight (kg)" in response.json()["message"]


def test_missing_wip_worksheet_returns_400():
    content = create_workbook(
        HEADERS,
        [["000123", "000045", 125.5]],
        sheet_name="Sheet1",
    )

    response = upload_workbook(content)

    assert response.status_code == 400
    assert "WIP worksheet" in response.json()["message"]


def test_invalid_file_extension_returns_400():
    response = upload_workbook(
        b"some content",
        filename="test.csv",
    )

    assert response.status_code == 400
    assert "valid .xlsx" in response.json()["message"]


def test_empty_file_returns_400():
    response = upload_workbook(b"")

    assert response.status_code == 400
    assert "empty" in response.json()["message"]


def test_unreadable_workbook_returns_400():
    response = upload_workbook(b"not a valid Excel workbook")

    assert response.status_code == 400
    assert "not a readable" in response.json()["message"]


def test_missing_file_returns_400():
    response = client.post("/api/wip-import/preview")

    assert response.status_code == 400
    assert "upload an Excel workbook" in response.json()["message"]

def test_duplicate_required_header_returns_400():
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "WIP"

    worksheet.append([
        "Batch ID",
        "Production Order",
        "Batch Weight (kg)",
        " batch id ",
    ])

    file = BytesIO()
    workbook.save(file)
    file.seek(0)

    response = client.post(
        "/api/wip-import/preview",
        files={
            "file": (
                "duplicate-header.xlsx",
                file,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )

    assert response.status_code == 400
    assert "Duplicated required column(s): Batch ID." in response.json()["message"]