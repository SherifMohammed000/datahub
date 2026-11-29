import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


class Config:
    SECRET_KEY = os.getenv("SECRET_KEY", "default_secret_key_ghana_bundles")
    
    # Database config: default to SQLite in the base directory
    # Automatically fixes 'postgres://' URI scheme for SQLAlchemy 1.4+ compatibility
    db_url = os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'datahub.db'}")
    if db_url.startswith("postgres://"):
        db_url = db_url.replace("postgres://", "postgresql://", 1)
    
    SQLALCHEMY_DATABASE_URI = db_url
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
    } if not db_url.startswith("sqlite") else {}

    # Swappable modules configuration
    DATA_PROVIDER = os.getenv("DATA_PROVIDER", "mock").lower()
    PAYMENT_GATEWAY = os.getenv("PAYMENT_GATEWAY", "mock").lower()

    # Paystack configuration
    PAYSTACK_SECRET_KEY = os.getenv("PAYSTACK_SECRET_KEY", "")
    PAYSTACK_PUBLIC_KEY = os.getenv("PAYSTACK_PUBLIC_KEY", "")
    PAYSTACK_BASE_URL = os.getenv("PAYSTACK_BASE_URL", "https://api.paystack.co")

    # Hubtel configuration
    HUBTEL_CLIENT_ID = os.getenv("HUBTEL_CLIENT_ID", "")
    HUBTEL_CLIENT_SECRET = os.getenv("HUBTEL_CLIENT_SECRET", "")
    HUBTEL_MERCHANT_ACCOUNT_NUMBER = os.getenv("HUBTEL_MERCHANT_ACCOUNT_NUMBER", "")

    # Generic provider configuration
    GENERIC_PROVIDER_URL = os.getenv("GENERIC_PROVIDER_URL", "")
    GENERIC_PROVIDER_API_KEY = os.getenv("GENERIC_PROVIDER_API_KEY", "")

    # Branding
    BRAND_NAME = os.getenv("BRAND_NAME", "DataHub Ghana")
    BRAND_PHONE_SUPPORT = os.getenv("BRAND_PHONE_SUPPORT", "+233540000000")
