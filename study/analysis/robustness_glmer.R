# Robustness check (pre-registered): mixed logistic regression on individual
# exposures, Phase 3 only, controlling for each participant's Phase 1 score.
#
#   Rscript study/analysis/robustness_glmer.R study/analysis/output
#
# Needs: install.packages(c("lme4", "dplyr", "readr", "emmeans"))

suppressPackageStartupMessages({
  library(lme4); library(dplyr); library(readr); library(emmeans)
})

args <- commandArgs(trailingOnly = TRUE)
out_dir <- if (length(args) > 0) args[1] else "study/analysis/output"

exposures <- read_csv(file.path(out_dir, "exposures.csv"), show_col_types = FALSE)
wide <- read_csv(file.path(out_dir, "participants_wide.csv"), show_col_types = FALSE)

transfer <- exposures %>%
  filter(Phase == 3, Primary, !is.na(Resisted)) %>%
  left_join(wide %>% select(Participant_ID, Baseline_Score), by = "Participant_ID") %>%
  mutate(
    Arm = factor(Arm, levels = c("static", "adaptive", "none")),
    Baseline_c = Baseline_Score - mean(Baseline_Score, na.rm = TRUE)
  )

# Primary robustness model
m1 <- glmer(Resisted ~ Arm + Baseline_c + (1 | Participant_ID) + (1 | Pattern_Type),
            data = transfer, family = binomial,
            control = glmerControl(optimizer = "bobyqa"))
print(summary(m1))
print(emmeans(m1, pairwise ~ Arm, type = "response"))

# Exploratory: does baseline susceptibility moderate Adaptive vs Static?
m2 <- update(m1, . ~ . + Arm:Baseline_c)
print(anova(m1, m2))

# Exploratory (H3, trial level): catch pattern in Phase 2
catch <- exposures %>% filter(Catch_Pattern, !is.na(Resisted)) %>%
  mutate(Aided = Arm %in% c("static", "adaptive"))
if (length(unique(catch$Aided)) == 2) print(summary(glm(Resisted ~ Aided, data = catch, family = binomial)))
