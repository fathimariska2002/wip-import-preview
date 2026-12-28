
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Boolean,
    DateTime,
    ForeignKey,
    func,
)
from sqlalchemy.orm import relationship

from app.database import Base


# ==========================================
# ADMIN MODEL
# ==========================================

class Admin(Base):
    __tablename__ = "admins"

    id = Column(Integer, primary_key=True, index=True)

    full_name = Column(String(150), nullable=False)

    email = Column(
        String(255),
        unique=True,
        index=True,
        nullable=False
    )

    hashed_password = Column(String(255), nullable=False)

    is_active = Column(
        Boolean,
        default=True,
        nullable=False
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )


# ==========================================
# VALIDATION HISTORY MODEL
# ==========================================

class ValidationHistory(Base):
    __tablename__ = "validation_history"

    id = Column(Integer, primary_key=True, index=True)

    admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True, index=True)

    file_name = Column(String(255), nullable=False)

    total_rows = Column(Integer, nullable=False)

    valid_rows = Column(Integer, nullable=False)

    invalid_rows = Column(Integer, nullable=False)

    success_rate = Column(Float, nullable=False)

    status = Column(
        String(50),
        default="completed",
        nullable=False
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    errors = relationship(
        "ValidationError",
        back_populates="validation",
        cascade="all, delete-orphan"
    )


# ==========================================
# VALIDATION ERROR MODEL
# ==========================================

class ValidationError(Base):
    __tablename__ = "validation_errors"

    id = Column(Integer, primary_key=True, index=True)

    validation_id = Column(
        Integer,
        ForeignKey("validation_history.id", ondelete="CASCADE"),
        nullable=False
    )

    row_number = Column(Integer, nullable=False)

    column_name = Column(String(255), nullable=False)

    error_message = Column(String(1000), nullable=False)

    original_value = Column(String(1000), nullable=True)

    suggested_correction = Column(String(1000), nullable=True)

    validation = relationship(
        "ValidationHistory",
        back_populates="errors"
    )


# ==========================================
# ACTIVITY LOG MODEL
# ==========================================

class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, index=True)

    admin_id = Column(Integer, ForeignKey("admins.id"), nullable=True, index=True)

    action = Column(String(255), nullable=False)

    description = Column(String(1000), nullable=False)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
