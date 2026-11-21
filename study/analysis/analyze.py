#!/usr/bin/env python3
"""
Pre-registered primary analysis (see study/ANALYSIS_PLAN.md). Run after
build_exposures.py:

    python3 study/analysis/analyze.py [--wide study/analysis/output/participants_wide.csv]

Design (decided 18 Nov 2026): two arms, none vs adaptive.
H2 (primary): ANCOVA  Transfer_Score ~ Arm + Baseline_Score + Shop_Order, with the planned
contrast Adaptive − None. (Static contrasts are run only if a static arm exists.) Reported as an adjusted mean difference and a
standardised effect size (d, using the pooled within-arm SD of Transfer_Score)
with 95% CIs. p-values are printed but are not the headline. Shop_Order
(PaperNook or NutriNova as the baseline shop, balanced within arm since
18 Nov 2026) enters only when both orders are present.

H1 (manipulation check): same model with Aided_Score as the outcome.
H3 (complacency): catch-pattern resistance in Phase 2, aided arms vs None.
RQ1 (detection, the primary research question) is analysed in detection.py.
Task 1 (product choice) since 18 Nov 2026: two products meet the criteria and are
equal in price and rating, one carries the dark patterns (audit D5). Resisted =
the clean one; choices that miss the criteria are task errors (Task1_Criteria_Met),
not scored as resisted or manipulated.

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
    """OLS of outcome on arm dummies + baseline (+ shop order); returns the planned contrast a − b."""
    data = df.dropna(subset=[outcome, "Baseline_Score", "Arm"]).copy()
    arms = sorted(data["Arm"].unique())
    if not set(contrast) <= set(arms):
        return {"error": f"need both {contrast} in the data; have {arms}"}
    reference = contrast[1]
    others = [a for a in arms if a != reference]
    order_cols = []
    if "Shop_Order" in data and data["Shop_Order"].nunique() > 1:
        order_cols = [(data["Shop_Order"] == "protein_first").astype(float).to_numpy()]
    X = np.column_stack(
        [np.ones(len(data))]
        + [(data["Arm"] == a).astype(float).to_numpy() for a in others]
        + order_cols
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
        "order_adjusted": bool(order_cols),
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
    print(f"   n = {result['n']}  {result['n_per_arm']}"
          + ("  (adjusted for shop order)" if result.get("order_adjusted") else ""))
    print(f"   adjusted difference = {result['adjusted_difference']:.3f} "
          f"[{result['ci95'][0]:.3f}, {result['ci95'][1]:.3f}]")
    print(f"   d = {result['d']:.2f} [{result['d_ci95'][0]:.2f}, {result['d_ci95'][1]:.2f}]")
    print(f"   t({result['df']}) = {result['t']:.2f}, p = {result['p_two_sided']:.3f} (two-sided)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--wide", default=str(HERE / "output" / "participants_wide.csv"))
    wide = pd.read_csv(parser.parse_args().wide)

    print("Arms:", wide["Arm"].value_counts().to_dict())
    arms_present = set(wide["Arm"])
    report("H2 primary — Transfer: Adaptive − None (controlling for Baseline)",
           ancova(wide, "Transfer_Score", ("adaptive", "none")))
    report("H1 manipulation check — Aided: Adaptive − None", ancova(wide, "Aided_Score", ("adaptive", "none")))
    if "static" in arms_present:
        report("Extra arm — Transfer: Adaptive − Static", ancova(wide, "Transfer_Score", ("adaptive", "static")))
        report("Extra arm — Transfer: Static − None", ancova(wide, "Transfer_Score", ("static", "none")))
    if "none" in arms_present:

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

    exploratory_literature(wide)
    print("\nExploratory — baseline × arm moderation is fitted in robustness_glmer.R.")


def exploratory_literature(wide: pd.DataFrame) -> None:
    """Checks drawn from the literature the design builds on. All exploratory."""
    print("\n══ Exploratory (literature-based) ══")

    # Krejtz et al. (2018): the Phase 0 arithmetic must raise pupil size vs rest,
    # otherwise the per-person load reference (and the adaptive low-load rule) is weak.
    if "Pupil_Arith_vs_Rest_pct" in wide:
        x = wide["Pupil_Arith_vs_Rest_pct"].dropna()
        if len(x) >= 3:
            t, p = stats.ttest_1samp(x, 0)
            print(f"\n── Phase 0 check: pupil during arithmetic vs rest = {x.mean():+.1f}% "
                  f"(n={len(x)}, t={t:.2f}, p={p:.3f}); {int((x > 0).sum())}/{len(x)} participants > 0")

    # Schmutz et al. (2009): subjective load differed between shops and correlated
    # with completion time (+) and satisfaction (−). Pool participant × site.
    rows = []
    for phase in (1, 2, 3):
        cols = {"tlx": f"TLX_P{phase}", "sat": f"Satisfaction_P{phase}"}
        if not set(cols.values()) <= set(wide.columns):
            continue
        times = [f"Task{k}_Time_P{phase}_s" for k in (1, 2, 3) if f"Task{k}_Time_P{phase}_s" in wide]
        part = pd.DataFrame({
            "Participant_ID": wide["Participant_ID"], "Phase": phase,
            "TLX": wide[cols["tlx"]], "Satisfaction": wide[cols["sat"]],
            "Time_s": wide[times].sum(axis=1, min_count=1) if times else np.nan,
        })
        rows.append(part)
    if rows:
        long = pd.concat(rows).dropna(subset=["TLX"])
        if len(long) >= 5:
            print("\n── Workload by site (raw NASA-TLX, mean):",
                  long.groupby("Phase")["TLX"].mean().round(1).to_dict())
            for other in ("Time_s", "Satisfaction"):
                sub = long.dropna(subset=[other])
                if len(sub) >= 5:
                    rho, p = stats.spearmanr(sub["TLX"], sub[other])
                    print(f"   TLX vs {other}: Spearman ρ = {rho:.2f} (n={len(sub)} participant-sites, p={p:.3f})"
                          " — observations are not independent; confirm with a mixed model")

    # Stuyven et al. (2000): resisting = inhibiting the prepotent option. Share of
    # decisions where the eyes went to the manipulative option first, by phase and arm.
    # Phase 4 recognition test: knowledge of tactic names on unseen shops (secondary).
    if "Recognition_Targeted" in wide and wide["Recognition_Targeted"].notna().any():
        print("\n── Recognition test (share correct), by arm")
        cols = [c for c in ("Recognition_Targeted", "Recognition_Catch", "Recognition_Foils") if c in wide]
        print(wide.groupby("Arm")[cols].mean().round(2).to_string())
        st = wide[wide["Arm"] == "static"]["Recognition_Targeted"].dropna()
        ad = wide[wide["Arm"] == "adaptive"]["Recognition_Targeted"].dropna()
        if len(st) > 1 and len(ad) > 1:
            u, p = stats.mannwhitneyu(ad, st, alternative="two-sided")
            print(f"   Adaptive − Static (targeted): {ad.mean() - st.mean():+.2f}, Mann-Whitney p = {p:.3f}")

    exp_path = HERE / "output" / "exposures.csv"
    if exp_path.exists():
        e = pd.read_csv(exp_path)
        # Equal-dose check: messages delivered per tactic in Phase 2 should match across arms.
        if "Messages_Delivered" in e:
            p2 = e[(e["Phase"] == 2) & e["Targeted_By_Intervention"]]
            if not p2.empty:
                print("\n── Dose check: mean messages per targeted tactic in Phase 2 (should be equal)")
                print(p2.groupby("Arm")["Messages_Delivered"].mean().round(2).to_string())
                ad = p2[p2["Arm"] == "adaptive"]
                if not ad.empty:
                    print("   Adaptive delivery moments:", ad["Delivery_Moment"].value_counts().to_dict())
        if "First_Option_Fixated" in e and e["First_Option_Fixated"].notna().any():
            d = e.dropna(subset=["First_Option_Fixated"])
            d = d.assign(manip_first=(d["First_Option_Fixated"] == "manipulative").astype(float))
            print("\n── Prepotent capture: share of decisions where the pushed option was looked at first")
            print(d.groupby(["Phase", "Arm"])["manip_first"].agg(["mean", "count"]).round(2).to_string())
            print("   Time to first look at the resisting option (s), median:",
                  d.groupby(["Phase", "Arm"])["Time_To_Resistant_Option_s"].median().round(2).to_dict())


if __name__ == "__main__":
    main()
