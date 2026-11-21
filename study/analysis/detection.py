#!/usr/bin/env python3
"""
RQ1 (primary): can human markers (eye + mouse) detect, at the moment of
decision, whether a participant is falling for a dark pattern?
Pre-registered in study/ANALYSIS_PLAN.md ("RQ1 detection"). Run after
build_exposures.py:

    python3 study/analysis/detection.py [--exposures study/analysis/output/exposures.csv]

Unit       one exposure = one scored decision on a dark pattern (Phases 1–3).
Label      Manipulated = 1 − Resisted (rows with no label are dropped; on
           Task 1 a choice that misses the criteria has no label, see SCORING.md).
Window     the 5 s before the decision event (W_* columns in exposures.csv).
Models     (all regularised logistic regression, L2, C = 1, standardised features)
  B   behaviour only: pattern type, phase, log time to decision, scrutiny action
  M   B + mouse window features
  E   B + eye window features (gaze on AOIs, fixations, pupil)
  EM  B + eye + mouse                                     ← the human-marker model
Validation leave-one-participant-out: every prediction comes from a model that
           never saw that participant (record-wise splits inflate accuracy,
           Saeb et al., 2017). Scaling and imputation are fitted on the training
           participants only.
Primary    AUC(EM) − AUC(B), 95% CI from a participant-cluster bootstrap (2,000).
Secondary  AUC(EM) − AUC(M) (does the eye add to the mouse?), AUC of each model
           with 95% CI, Brier score and calibration slope, and the spread of
           per-participant AUCs (participants with both outcomes only).
           A label-permutation test (within participant, 1,000) gives the
           chance level of AUC(EM).

Missing eye data (no gaze, tracker skipped, invalid window) is imputed with the
training mean plus a missing-indicator column, so sessions without gaze still
count for B and M; the share of rows with gaze is reported.

Needs numpy, pandas, scipy.
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import optimize, stats

HERE = Path(__file__).resolve().parent
SEED = 20261118
C_REG = 1.0
N_BOOT = 2000
N_PERM = 1000

BEHAVIOUR_NUMERIC = ["Log_Time_To_Decision", "Scrutiny_Action"]
MOUSE = ["W_Mouse_Hover_Pattern_ms", "W_Mouse_Considered", "W_Mouse_Distance_Events",
         "Decision_MAD_Ratio", "Decision_X_Flips", "Decision_Competitor_ms"]
EYE = ["W_Gaze_Pattern_ms", "W_Gaze_Pattern_Fix", "W_Gaze_Intervention_ms", "W_Gaze_Resistant_ms",
       "W_Gaze_Manipulative_ms", "W_Fixations", "W_Mean_Fix_ms", "W_Pupil_LC_pct"]


def prepare(exp: pd.DataFrame) -> pd.DataFrame:
    df = exp.dropna(subset=["Resisted"]).copy()
    df = df[df["Phase"].isin([1, 2, 3])]
    df["Manipulated"] = 1 - df["Resisted"].astype(float)
    df["Log_Time_To_Decision"] = np.log1p(pd.to_numeric(df.get("Time_To_Decision_s"), errors="coerce").clip(lower=0))
    for col in BEHAVIOUR_NUMERIC + MOUSE + EYE:
        df[col] = pd.to_numeric(df[col], errors="coerce") if col in df else np.nan
    # Luminance-corrected pupil when available, else the raw % change.
    if "W_Pupil_pct" in df:
        df["W_Pupil_LC_pct"] = df["W_Pupil_LC_pct"].fillna(pd.to_numeric(df["W_Pupil_pct"], errors="coerce"))
    return df.reset_index(drop=True)


def design(train: pd.DataFrame, test: pd.DataFrame, numeric: list[str]):
    """Dummies for pattern and phase; numeric columns imputed with the training
    mean (+ missing indicators) and standardised with training statistics."""
    def block(d: pd.DataFrame) -> pd.DataFrame:
        parts = [pd.get_dummies(d["Pattern_Type"].astype(str), prefix="pat"),
                 pd.get_dummies(d["Phase"].astype(int).astype(str), prefix="ph")]
        num = d[numeric].copy()
        for c in numeric:
            num[f"{c}__missing"] = num[c].isna().astype(float)
        parts.append(num)
        return pd.concat(parts, axis=1)

    a, b = block(train), block(test)
    b = b.reindex(columns=a.columns, fill_value=0.0)
    mean = a[numeric].mean()
    a[numeric], b[numeric] = a[numeric].fillna(mean).fillna(0.0), b[numeric].fillna(mean).fillna(0.0)
    sd = a.std(ddof=0).replace(0, 1.0)
    mu = a.mean()
    keep = [c for c in a.columns if a[c].std(ddof=0) > 0]
    xa = ((a[keep] - mu[keep]) / sd[keep]).to_numpy(dtype=float)
    xb = ((b[keep] - mu[keep]) / sd[keep]).to_numpy(dtype=float)
    return xa, xb


def fit_logistic(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """L2-penalised logistic regression (intercept unpenalised)."""
    X = np.column_stack([np.ones(len(x)), x])
    lam = 1.0 / C_REG

    def loss(w):
        z = X @ w
        nll = np.sum(np.logaddexp(0, z) - y * z)
        return nll + 0.5 * lam * np.sum(w[1:] ** 2)

    def grad(w):
        p = 1 / (1 + np.exp(-(X @ w)))
        g = X.T @ (p - y)
        g[1:] += lam * w[1:]
        return g

    res = optimize.minimize(loss, np.zeros(X.shape[1]), jac=grad, method="L-BFGS-B")
    return res.x


def predict(w: np.ndarray, x: np.ndarray) -> np.ndarray:
    return 1 / (1 + np.exp(-(np.column_stack([np.ones(len(x)), x]) @ w)))


def lopo_predictions(df: pd.DataFrame, numeric: list[str], labels: np.ndarray | None = None) -> np.ndarray:
    y_all = df["Manipulated"].to_numpy(dtype=float) if labels is None else labels
    pred = np.full(len(df), np.nan)
    for pid in df["Participant_ID"].unique():
        test = (df["Participant_ID"] == pid).to_numpy()
        ytr = y_all[~test]
        if len(np.unique(ytr)) < 2:
            continue
        xa, xb = design(df[~test], df[test], numeric)
        pred[test] = predict(fit_logistic(xa, ytr), xb)
    return pred


def auc(y: np.ndarray, p: np.ndarray) -> float:
    ok = ~np.isnan(p)
    y, p = y[ok], p[ok]
    pos, neg = p[y == 1], p[y == 0]
    if len(pos) == 0 or len(neg) == 0:
        return np.nan
    return float(stats.mannwhitneyu(pos, neg, alternative="two-sided").statistic / (len(pos) * len(neg)))


def calibration(y: np.ndarray, p: np.ndarray) -> tuple[float, float]:
    ok = ~np.isnan(p)
    y, p = y[ok], np.clip(p[ok], 1e-6, 1 - 1e-6)
    brier = float(np.mean((p - y) ** 2))
    logit = np.log(p / (1 - p)).reshape(-1, 1)
    slope = fit_logistic_unpenalised(logit, y)
    return brier, slope


def fit_logistic_unpenalised(x: np.ndarray, y: np.ndarray) -> float:
    X = np.column_stack([np.ones(len(x)), x])
    res = optimize.minimize(lambda w: np.sum(np.logaddexp(0, X @ w) - y * (X @ w)), np.zeros(2), method="BFGS")
    return float(res.x[1])


def cluster_bootstrap(df: pd.DataFrame, preds: dict[str, np.ndarray], rng: np.random.Generator):
    pids = df["Participant_ID"].unique()
    index = {pid: np.flatnonzero(df["Participant_ID"].to_numpy() == pid) for pid in pids}
    y = df["Manipulated"].to_numpy(dtype=float)
    draws = {k: [] for k in preds}
    for _ in range(N_BOOT):
        rows = np.concatenate([index[p] for p in rng.choice(pids, size=len(pids), replace=True)])
        for k, p in preds.items():
            draws[k].append(auc(y[rows], p[rows]))
    return {k: np.array(v) for k, v in draws.items()}


def ci(values: np.ndarray) -> tuple[float, float]:
    v = values[~np.isnan(values)]
    return (float(np.percentile(v, 2.5)), float(np.percentile(v, 97.5))) if len(v) else (np.nan, np.nan)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--exposures", default=str(HERE / "output" / "exposures.csv"))
    parser.add_argument("--quick", action="store_true", help="200 bootstrap / 100 permutation draws (testing only)")
    args = parser.parse_args()
    global N_BOOT, N_PERM
    if args.quick:
        N_BOOT, N_PERM = 200, 100

    df = prepare(pd.read_csv(args.exposures))
    y = df["Manipulated"].to_numpy(dtype=float)
    n_pid = df["Participant_ID"].nunique()
    print(f"RQ1 detection — {len(df)} labelled exposures from {n_pid} participants; "
          f"manipulated in {y.mean():.0%}; gaze available for {df['W_Gaze_Valid'].notna().mean():.0%} of rows")
    if n_pid < 3 or len(np.unique(y)) < 2:
        print("Not estimable: need at least 3 participants and both outcomes.")
        return

    models = {"B": BEHAVIOUR_NUMERIC, "M": BEHAVIOUR_NUMERIC + MOUSE,
              "E": BEHAVIOUR_NUMERIC + EYE, "EM": BEHAVIOUR_NUMERIC + EYE + MOUSE}
    preds = {k: lopo_predictions(df, cols) for k, cols in models.items()}
    rng = np.random.default_rng(SEED)
    boot = cluster_bootstrap(df, preds, rng)

    print("\n── AUC per model (leave-one-participant-out), 95% cluster-bootstrap CI")
    for k in models:
        brier, slope = calibration(y, preds[k])
        lo, hi = ci(boot[k])
        print(f"   {k:<3} AUC {auc(y, preds[k]):.3f} [{lo:.3f}, {hi:.3f}]   Brier {brier:.3f}   calibration slope {slope:.2f}")

    for title, a, b in (("PRIMARY  EM − B (value of eye + mouse over behaviour)", "EM", "B"),
                        ("Secondary EM − M (value of the eye over the mouse)", "EM", "M")):
        diff = auc(y, preds[a]) - auc(y, preds[b])
        lo, hi = ci(boot[a] - boot[b])
        print(f"\n── {title}\n   ΔAUC = {diff:+.3f} [{lo:+.3f}, {hi:+.3f}]")

    # Chance level for EM: permute labels within participant, refit, recompute AUC.
    perm = []
    pid_rows = [np.flatnonzero(df["Participant_ID"].to_numpy() == p) for p in df["Participant_ID"].unique()]
    for _ in range(N_PERM):
        yp = y.copy()
        for rows in pid_rows:
            yp[rows] = rng.permutation(yp[rows])
        perm.append(auc(yp, lopo_predictions(df, models["EM"], labels=yp)))
    perm = np.array(perm)
    observed = auc(y, preds["EM"])
    print(f"\n── Permutation test for EM: observed AUC {observed:.3f}, chance mean {np.nanmean(perm):.3f}, "
          f"p = {(1 + np.sum(perm >= observed)) / (1 + np.sum(~np.isnan(perm))):.3f}")

    per = []
    for pid, rows in zip(df["Participant_ID"].unique(), pid_rows):
        a = auc(y[rows], preds["EM"][rows])
        if not np.isnan(a):
            per.append(a)
    if per:
        print(f"\n── Per-participant AUC (EM), {len(per)} participants with both outcomes: "
              f"median {np.median(per):.2f}, range {min(per):.2f}–{max(per):.2f}")

    out = HERE / "output" / "detection_predictions.csv"
    out.parent.mkdir(parents=True, exist_ok=True)
    df.assign(**{f"P_{k}": v for k, v in preds.items()})[
        ["Participant_ID", "Arm", "Phase", "Pattern_Type", "Manipulated"] + [f"P_{k}" for k in preds]
    ].to_csv(out, index=False)
    print(f"\nPredictions written to {out}")


if __name__ == "__main__":
    main()
