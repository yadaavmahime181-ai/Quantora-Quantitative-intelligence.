from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_health():
    assert client.get("/health").json()["status"] == "ok"


def test_analyze_endpoint(retail_bytes):
    r = client.post("/analyze", files={"file": ("retail.csv", retail_bytes, "text/csv")}, data={"currency": "INR"})
    assert r.status_code == 200
    assert r.json()["health"]["available"]


def test_process_endpoint_includes_engine_and_legacy(retail_bytes):
    r = client.post("/process", files={"file": ("retail.csv", retail_bytes, "text/csv")})
    assert r.status_code == 200
    body = r.json()
    assert "engine" in body and "kpis" in body


def test_rejects_non_business_file():
    csv = b"class,cap-shape\np,x\ne,b\n"
    r = client.post("/analyze", files={"file": ("mush.csv", csv, "text/csv")})
    assert r.status_code == 422
    assert "sales" in r.json()["detail"].lower()


def test_feasibility_validation():
    assert client.post("/feasibility", json={"business_type": "cafe"}).status_code == 422
    ok = client.post("/feasibility", json={"business_type": "cafe", "avg_price": 150})
    assert ok.status_code == 200
