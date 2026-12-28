from app.database import test_database_connection

try:
    database_name = test_database_connection()
    print("PostgreSQL connected successfully!")
    print(f"Connected database: {database_name}")

except Exception as error:
    print("Database connection failed:")
    print(error)