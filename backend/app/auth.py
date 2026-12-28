
import os
import time
import hmac
import hashlib
import secrets
import base64

from pydantic import BaseModel, EmailStr
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Request,
    Response,
    status,
)
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Admin


router = APIRouter(
    prefix="/api/auth",
    tags=["Authentication"],
)

SESSION_COOKIE = "wip_session"
SESSION_DURATION = 7 * 24 * 60 * 60

SECRET_KEY = os.getenv("SECRET_KEY")

if not SECRET_KEY:
    raise RuntimeError(
        "SECRET_KEY is missing from backend/.env"
    )


# ==========================================
# REQUEST SCHEMAS
# ==========================================

class AdminCreateRequest(BaseModel):
    full_name: str
    email: EmailStr
    password: str


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


# ==========================================
# PASSWORD HASHING
# ==========================================

def hash_password(password: str) -> str:
    iterations = 600000
    salt = secrets.token_bytes(16)

    hashed = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        iterations,
    )

    salt_encoded = base64.urlsafe_b64encode(
        salt
    ).decode("ascii")

    hash_encoded = base64.urlsafe_b64encode(
        hashed
    ).decode("ascii")

    return (
        f"pbkdf2_sha256${iterations}$"
        f"{salt_encoded}${hash_encoded}"
    )


def verify_password(
    password: str,
    stored_hash: str,
) -> bool:

    try:
        algorithm, iterations, salt, expected = (
            stored_hash.split("$")
        )

        if algorithm != "pbkdf2_sha256":
            return False

        salt_bytes = base64.urlsafe_b64decode(salt)
        expected_bytes = base64.urlsafe_b64decode(expected)

        actual = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt_bytes,
            int(iterations),
        )

        return hmac.compare_digest(
            actual,
            expected_bytes,
        )

    except (ValueError, TypeError):
        return False


# ==========================================
# SESSION MANAGEMENT
# ==========================================

def create_session_token(admin_id: int) -> str:
    timestamp = int(time.time())

    payload = f"{admin_id}.{timestamp}"

    signature = hmac.new(
        SECRET_KEY.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    return f"{payload}.{signature}"


def verify_session_token(token: str):

    try:
        admin_id, timestamp, signature = token.split(".")

        payload = f"{admin_id}.{timestamp}"

        expected_signature = hmac.new(
            SECRET_KEY.encode("utf-8"),
            payload.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

        if not hmac.compare_digest(
            signature,
            expected_signature,
        ):
            return None

        issued_at = int(timestamp)

        if time.time() - issued_at > SESSION_DURATION:
            return None

        if issued_at > time.time() + 60:
            return None

        return int(admin_id)

    except (ValueError, TypeError):
        return None


def get_current_admin(
    request: Request,
    db: Session = Depends(get_db),
):

    token = request.cookies.get(SESSION_COOKIE)

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Please sign in to continue.",
        )

    admin_id = verify_session_token(token)

    if admin_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
        )

    admin = db.query(Admin).filter(
        Admin.id == admin_id
    ).first()

    if admin is None or not admin.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="This account is unavailable.",
        )

    return admin


# ==========================================
# PUBLIC ADMIN REGISTRATION
# ==========================================

@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
)
def register_admin(
    admin_data: AdminCreateRequest,
    db: Session = Depends(get_db),
):

    full_name = admin_data.full_name.strip()
    email = str(admin_data.email).strip().lower()
    password = admin_data.password

    if not full_name:
        raise HTTPException(
            status_code=400,
            detail="Full name is required.",
        )

    if len(full_name) > 150:
        raise HTTPException(
            status_code=400,
            detail="Full name must be 150 characters or fewer.",
        )

    if len(password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters.",
        )

    if len(password) > 128:
        raise HTTPException(
            status_code=400,
            detail="Password is too long.",
        )

    existing_admin = db.query(Admin).filter(
        Admin.email == email
    ).first()

    if existing_admin:
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists.",
        )

    new_admin = Admin(
        full_name=full_name,
        email=email,
        hashed_password=hash_password(password),
        is_active=True,
    )

    try:
        db.add(new_admin)
        db.commit()
        db.refresh(new_admin)

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to create the account.",
        )

    return {
        "message": "Account created successfully. You can now log in.",
        "admin": {
            "id": new_admin.id,
            "full_name": new_admin.full_name,
            "email": new_admin.email,
            "role": "Administrator",
        },
    }


# ==========================================
# ADMIN LOGIN
# ==========================================

@router.post("/login")
def login_admin(
    login_data: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
):

    email = str(login_data.email).strip().lower()

    admin = db.query(Admin).filter(
        Admin.email == email
    ).first()

    if (
        admin is None
        or not verify_password(
            login_data.password,
            admin.hashed_password,
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email address or password.",
        )

    if not admin.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated.",
        )

    token = create_session_token(admin.id)

    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        max_age=SESSION_DURATION,
        httponly=True,
        secure=False,
        samesite="lax",
        path="/",
    )

    return {
        "message": "Login successful.",
        "user": {
            "id": admin.id,
            "full_name": admin.full_name,
            "email": admin.email,
            "role": "Administrator",
        },
    }


# ==========================================
# CURRENT LOGGED-IN ADMIN
# ==========================================

@router.get("/me")
def get_logged_in_admin(
    admin: Admin = Depends(get_current_admin),
):

    return {
        "user": {
            "id": admin.id,
            "full_name": admin.full_name,
            "email": admin.email,
            "role": "Administrator",
        },
    }


# ==========================================
# ADMIN LOGOUT
# ==========================================

@router.post("/logout")
def logout_admin(response: Response):

    response.delete_cookie(
        key=SESSION_COOKIE,
        path="/",
        httponly=True,
        secure=False,
        samesite="lax",
    )

    return {
        "message": "Logged out successfully."
    }
