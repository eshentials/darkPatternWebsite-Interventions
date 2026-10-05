#!/usr/bin/env python3
"""
Pre-registered primary analysis (see study/ANALYSIS_PLAN.md). Run after
build_exposures.py:

    python3 study/analysis/analyze.py [--wide study/analysis/output/participants_wide.csv]

H2 (primary): ANCOVA  Transfer_Score ~ Arm + Baseline_Score, with the planned
contrast Adaptive − Static. Reported as an adjusted mean difference and a
standardised effect size (d, using the pooled within-arm SD of Transfer_Score)
with 95% CIs. p-values are printed but are not the headline.

H1 (manipulation check): same model with Aided_Score as the outcome.
H3 (complacency): catch-pattern resistance in Phase 2, aided arms vs None.

The trial-level robustness model (mixed logistic regression) is in
robustness_glmer.R.

Needs numpy, pandas, scipy.
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

HERE = Path(__file__).resolve().parent


def ancova(df: pd.DataFrame, outcome: str, contrast: tuple[str, str]) -> dict:
    """OLS of outcome on arm dummies + baseline; returns the planned contrast a − b."""
    data = df.dropna(subset=[outcome, "Baseline_Score", "Arm"]).copy()
    arms = sorted(data["Arm"].unique())
    if not set(contrast) <= set(arms):
        return {"error": f"need both {contrast} in the data; have {arms}"}
    reference = contrast[1]
    others = [a for a in arms if a != reference]
    X = np.column_stack(
        [np.ones(len(data))]
        + [(data["Arm"] == a).astype(float).to_numpy() for a in others]
        + [data["Baseline_Score"].to_numpy(dtype=float)]
    )
    y = data[outcome].to_numpy(dtype=float)
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    resid = y - X @ beta
    dof = len(y) - X.shape[1]
    if dof <= 0:
        return {"error": f"too few participants ({len(y)}) for the model"}
    sigma2 = resid @ resid / dof
    cov = sigma2 * np.linalg.pinv(X.T @ X)

    idx = 1 + others.index(contrast[0])
    estimate, se = beta[idx], np.sqrt(cov[idx, idx])
    t_crit = stats.t.ppf(0.975, dof)
    pooled_sd = np.sqrt(data.groupby("Arm")[outcome].var(ddof=1).mean())
    return {
        "n": len(y),
        "n_per_arm": data["Arm"].value_counts().to_dict(),
        "baseline_slope": beta[-1],
        "adjusted_difference": estimate,
        "ci95": (estimate - t_crit * se, estimate + t_crit * se),
        "d": estimate / pooled_sd if pooled_sd > 0 else np.nan,
        "d_ci95": ((estimate - t_crit * se) / pooled_sd, (estimate + t_crit * se) / pooled_sd)
        if pooled_sd > 0 else (np.nan, np.nan),
        "t": estimate / se,
        "df": dof,
        "p_two_sided": 2 * stats.t.sf(abs(estimate / se), dof),
    }


def report(title: str, result: dict) -> None:
    print(f"\n── {title}")
    if "error" in result:
        print(f"   not estimable: {result['error']}")
        return
    print(f"   n = {result['n']}  {result['n_per_arm']}")
    print(f"   adjusted difference = {result['adjusted_difference']:.3f} "
          f"[{result['ci95'][0]:.3f}, {result['ci95'][1]:.3f}]")
    print(f"   d = {result['d']:.2f} [{result['d_ci95'][0]:.2f}, {result['d_ci95'][1]:.2f}]")
    print(f"   t({result['df']}) = {result['t']:.2f}, p = {result['p_two_sided']:.3f} (two-sided)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--wide", default=str(HERE / "output" / "participants_wide.csv"))
    wide = pd.read_csv(parser.parse_args().wide)

    print("Arms:", wide["Arm"].value_counts().to_dict())
    report("H2 primary — Transfer: Adaptive − Static (controlling for Baseline)",
           ancova(wide, "Transfer_Score", ("adaptive", "static")))
    if "none" in set(wide["Arm"]):
        report("Secondary — Transfer: Static − None", ancova(wide, "Transfer_Score", ("static", "none")))
        report("Secondary — Transfer: Adaptive − None", ancova(wide, "Transfer_Score", ("adaptive", "none")))
        report("H1 manipulation check — Aided: Static − None", ancova(wide, "Aided_Score", ("static", "none")))
        report("H1 manipulation check — Aided: Adaptive − None", ancova(wide, "Aided_Score", ("adaptive", "none")))

        # H3: proportion resisting the untargeted catch pattern in Phase 2.
        catch = wide.dropna(subset=["Catch_Resisted"])
        aided = catch[catch["Arm"].isin(["static", "adaptive"])]["Catch_Resisted"]
        none = catch[catch["Arm"] == "none"]["Catch_Resisted"]
        if len(aided) and len(none):
            diff = aided.mean() - none.mean()
            se = np.sqrt(aided.var(ddof=1) / len(aided) + none.var(ddof=1) / len(none))
            print("\n── H3 complacency — catch pattern resisted, aided − None (predicted < 0)")
            print(f"   aided {aided.mean():.2f} (n={len(aided)}), none {none.mean():.2f} (n={len(none)})")
            print(f"   difference = {diff:.3f} [{diff - 1.96 * se:.3f}, {diff + 1.96 * se:.3f}]")
            table = [[int(aided.sum()), int(len(aided) - aided.sum())], [int(none.sum()), int(len(none) - none.sum())]]
            print(f"   Fisher exact p (one-sided, aided < none) = {stats.fisher_exact(table, alternative='less')[1]:.3f}")

    print("\nExploratory — baseline × arm moderation is fitted in robustness_glmer.R.")


if __name__ == "__main__":
    main()
