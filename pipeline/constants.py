"""
Shared class constants for the FairwayIQ segmentation pipeline.

Single source of truth for class IDs, names, and colors used across
all pipeline steps (02_ndvi_baseline, 03_label_generator, 04_eval, 05_export).
"""

# Class ID mapping: name -> integer
CLASS_IDS = {
    "unknown": 0,
    "fairway": 1,
    "green": 2,
    "bunker": 3,
    "water": 4,
    "tee_box": 5,
    "rough": 6,
}

# Reverse mapping: integer -> name
CLASS_NAMES = {v: k for k, v in CLASS_IDS.items()}

# Convenience aliases matching the old per-file constants
CLASS_BACKGROUND = CLASS_IDS["unknown"]
CLASS_FAIRWAY = CLASS_IDS["fairway"]
CLASS_GREEN = CLASS_IDS["green"]
CLASS_BUNKER = CLASS_IDS["bunker"]
CLASS_WATER = CLASS_IDS["water"]
CLASS_TEE_BOX = CLASS_IDS["tee_box"]
CLASS_ROUGH = CLASS_IDS["rough"]

NUM_CLASSES = len(CLASS_IDS)

# Visualization colors (RGBA) for each class
CLASS_COLORS = {
    0: (0.3, 0.3, 0.3, 0.5),     # unknown / background — gray
    1: (0.30, 0.69, 0.31, 0.8),   # fairway — green
    2: (0.13, 0.59, 0.95, 0.8),   # green — blue
    3: (1.00, 0.76, 0.03, 0.8),   # bunker — amber
    4: (0.01, 0.66, 0.96, 0.8),   # water — light blue
    5: (0.61, 0.15, 0.69, 0.8),   # tee_box — purple
    6: (0.55, 0.76, 0.29, 0.5),   # rough — olive
}

# Integer-to-name mapping for the 6 non-background feature classes used in export
CLASS_MAP = {
    1: "fairway",
    2: "green",
    3: "bunker",
    4: "water",
    5: "tee_box",
}
