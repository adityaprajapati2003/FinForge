import json

import pandas as pd
import pytest

from ml.src.features.provenance import chronological_split, model_feature_names, validate_feature_provenance
from ml.src.ingestion.json_to_csv import convert_json_to_csv
from ml.src.labels.build_labels import build_label, load_label_definition
from ml.src.synthetic.generate import generate_synthetic_data


def record(**overrides):
    value = {
        "prediction_date": "2024-01-01",
        "coverage_start": "2020-01-01",
        "coverage_end": "2025-01-01",
        "coverage_known": True,
        "funding_date": None,
        "funding_type": None,
    }
    value.update(overrides)
    return value


def test_label_funded_and_not_funded():
    definition = load_label_definition()
    assert build_label(record(funding_date="2024-06-01", funding_type="priced_equity"), definition) == "funded"
    assert build_label(record(), definition) == "not_funded"


def test_label_excludes_censored_and_unknown_coverage():
    assert build_label(record(coverage_end="2024-06-01")) == "censored_window"
    assert build_label(record(coverage_known=False)) == "unknown_coverage"


def test_feature_with_future_collection_date_fails():
    with pytest.raises(ValueError, match="after prediction cutoff"):
        validate_feature_provenance([{
            "name": "revenue", "unit": "INR", "period": "FY2024", "source": "founder",
            "collected_date": "2025-01-01", "verification_status": "unverified",
            "prediction_cutoff": "2024-12-31",
        }])


def test_protected_features_are_audit_only():
    feature = {
        "name": "region", "unit": "category", "period": "current", "source": "founder",
        "collected_date": "2024-01-01", "verification_status": "unverified",
        "prediction_cutoff": "2024-01-01",
    }
    with pytest.raises(ValueError, match="protected audit-only"):
        model_feature_names([feature])


def test_chronological_split_is_ordered():
    frame = pd.DataFrame({"date": pd.date_range("2020-01-01", periods=20)}).sample(frac=1, random_state=4)
    train, validation, test = chronological_split(frame, "date")
    assert train.date.max() < validation.date.min() < test.date.min()


def test_generator_has_required_entities_missingness_and_imbalance():
    data = generate_synthetic_data(count=100, seed=7)
    assert set(data) == {"founders", "startups", "funding_rounds", "market_series"}
    assert all(
        item["data_notice"] == "synthetic data, not real-world performance"
        for records in data.values() for item in records
    )
    assert any(item["experience_years"] is None for item in data["founders"])
    positive = sum(item["funding_type"] == "priced_equity" for item in data["funding_rounds"])
    assert positive < 30


def test_json_conversion_preserves_source_and_reports_data_quality(tmp_path):
    source = tmp_path / "input.json"
    source.write_text(json.dumps([{"id": 1, "date": "2024-01-01"}, {"id": 1, "date": "bad"}]), encoding="utf-8")
    report = convert_json_to_csv(source, tmp_path / "processed")
    assert source.exists()
    assert report["record_count"] == 2
    assert report["duplicate_rows"] == 0
    assert report["date_conversion_errors"]["date"] == 1
    assert (tmp_path / "processed" / "input.csv").exists()


def test_json_conversion_rejects_invalid_json_and_writes_error_report(tmp_path):
    source = tmp_path / "broken.json"
    source.write_text("{", encoding="utf-8")
    with pytest.raises(ValueError, match="JSON conversion failed"):
        convert_json_to_csv(source, tmp_path / "processed")
    report = json.loads((tmp_path / "processed" / "broken.validation.json").read_text(encoding="utf-8"))
    assert report["source_preserved"] is True
    assert report["conversion_errors"]
