import os
import sys
import warnings
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("QUANTORA_OFFLINE", "1")      # no network calls in tests
warnings.filterwarnings("ignore")

SAMPLES = ROOT.parent / "sample_data"


@pytest.fixture(scope="session")
def retail_bytes():
    return (SAMPLES / "retail_orders.csv").read_bytes()


@pytest.fixture(scope="session")
def growth_bytes():
    return (SAMPLES / "existing_business_transactions.csv").read_bytes()


@pytest.fixture(scope="session")
def workbook_bytes():
    return (SAMPLES / "urbancart_workbook.xlsx").read_bytes()
