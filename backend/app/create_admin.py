
from getpass import getpass

from sqlalchemy.orm import Session

from app.database import engine
from app.models import Admin
from app.auth import hash_password


def main():

    print("\n===== CREATE FIRST ADMINISTRATOR =====\n")

    full_name = input("Full name: ").strip()
    email = input("Email address: ").strip().lower()

    password = getpass("Password: ")
    confirm_password = getpass("Confirm password: ")

    if not full_name:
        print("Error: Full name is required.")
        return

    if "@" not in email:
        print("Error: Enter a valid email address.")
        return

    if len(password) < 8:
        print("Error: Password must contain at least 8 characters.")
        return

    if password != confirm_password:
        print("Error: Passwords do not match.")
        return

    with Session(engine) as db:

        existing_admin = db.query(Admin).filter(
            Admin.email == email
        ).first()

        if existing_admin:
            print("An administrator with this email already exists.")
            return

        admin = Admin(
            full_name=full_name,
            email=email,
            hashed_password=hash_password(password),
            is_active=True
        )

        db.add(admin)
        db.commit()

        print("\nAdministrator created successfully!")
        print(f"Name: {admin.full_name}")
        print(f"Email: {admin.email}")


if __name__ == "__main__":
    main()
