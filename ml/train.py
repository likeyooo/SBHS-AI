"""Fit a small binary texture classifier. No runtime model framework is needed."""
import argparse
import csv
import json
import os
from pathlib import Path

os.environ.setdefault("OMP_NUM_THREADS", "6")
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import confusion_matrix, roc_auc_score


def load(directory, name):
    with (directory / (name + ".csv")).open(encoding="utf8") as file:
        rows = list(csv.DictReader(file))
    data = np.fromfile(directory / (name + ".features"), dtype="<f4").reshape(len(rows), -1)
    y = np.array([int(r["label"]) for r in rows])
    fold = np.array([int(r["fold"]) for r in rows])
    return data, y, fold


def export(model, threshold):
    trees = []
    for (predictor,) in model._predictors:
        tree = []
        for node in predictor.nodes:
            tree.append([float(node["value"])] if node["is_leaf"] else [
                int(node["feature_idx"]), float(node["num_threshold"]),
                int(node["left"]), int(node["right"])
            ])
        trees.append(tree)
    return {"version": "concrete-1", "bias": float(model._baseline_prediction.item()),
            "features": model.n_features_in_, "threshold": threshold, "trees": trees}


def metrics(target, prob, threshold):
    tn, fp, fn, tp = confusion_matrix(target, prob >= threshold).ravel().tolist()
    return {"n": int(target.size), "tp": tp, "fp": fp, "fn": fn, "tn": tn,
            "recall": round(tp / (tp + fn), 5), "precision": round(tp / max(1, tp + fp), 5),
            "specificity": round(tn / (fp + tn), 5),
            "auc": round(float(roc_auc_score(target, prob)), 5)}


def train(directory, output):
    sources = {s: load(directory, s) for s in ("metu", "sdnet")}
    parts, labels, weights = [], [], []
    for name, (data, y, fold) in sources.items():
        fit = fold >= 2
        parts.append(data[fit])
        labels.append(y[fit])
        # Give the more diverse SDNET walls a larger share. Downweight class imbalance.
        total = 20000 if name == "sdnet" else 13500
        weight = (total / 2) / np.bincount(y[fit])
        weights.append(weight[y[fit]])
        print(name, "training", np.bincount(y[fit]), flush=True)
    clf = HistGradientBoostingClassifier(max_leaf_nodes=15, max_iter=140, learning_rate=0.095,
                                         l2_regularization=2, random_state=71, early_stopping=False)
    clf.fit(np.concatenate(parts), np.concatenate(labels), sample_weight=np.concatenate(weights))
    valid = {}
    for name, (data, y, fold) in sources.items():
        valid[name] = (y[fold == 1], clf.predict_proba(data[fold == 1])[:, 1])
    # Limit false prompts on uncracked validation patches to at most 5% per dataset.
    threshold = max(float(np.quantile(p[y == 0], .95, method="higher")) for y, p in valid.values())
    threshold = float(np.ceil(threshold * 1000) / 1000)
    print("threshold", threshold)
    for name, (y, p) in valid.items():
        print(name, "validation", metrics(y, p, threshold))
    output.write_text(json.dumps(export(clf, threshold), separators=(",", ":")) + "\n", encoding="utf8")
    for name, (x, _, _) in sources.items():
        clf.predict_proba(x)[:, 1].astype("<f8").tofile(directory / (name + ".reference"))


def evaluate(directory):
    results = {}
    for name in ("metu", "sdnet", "hu"):
        _, y, fold = load(directory, name)
        predicted = np.fromfile(directory / (name + ".scores"), dtype="<f8")
        if name != "hu":
            expected = np.fromfile(directory / (name + ".reference"), dtype="<f8")
            np.testing.assert_allclose(predicted, expected, rtol=1e-10, atol=1e-10)
            print(name, "Python vs JS max difference", np.max(np.abs(expected - predicted)))
        threshold = json.loads(args.output.read_text(encoding="utf8"))["threshold"]
        for f in ([-1] if name == "hu" else [0, 1]):
            select = fold == f
            key = name + {-1: "_external", 0: "_test", 1: "_val"}[f]
            results[key] = metrics(y[select], predicted[select], threshold)
            print(key, results[key])
    Path(__file__).with_name("metrics.json").write_text(json.dumps(
        {"threshold": threshold, "results": results}, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("directory", type=Path)
    cli.add_argument("--output", type=Path, default=Path("public/vision/concrete.json"))
    cli.add_argument("--evaluate", action="store_true")
    args = cli.parse_args()
    if args.evaluate:
        evaluate(args.directory)
    else:
        train(args.directory, args.output)
