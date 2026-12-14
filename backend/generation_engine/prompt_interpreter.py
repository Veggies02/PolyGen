"""
Deterministic Structured Prompt Interpreter v2 for PolyGen GEM-02.
Parses natural-language prompts into structured ObjectSpecification objects:
- Object identity & category (word-boundary & phrase-specificity ranking)
- Real-world dimensions & unit conversion (cm, mm, m, metres, inches, ft, aspect ratios)
- Materials, finishes (matte, glossy, metallic, transparent, rough, smooth), & colors
- Shape descriptors, orientation, component mentions, and complexity
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

from .spec_schema import (
    DimensionConstraints,
    MaterialFinish,
    MaterialSpec,
    ObjectSpecification,
    SpecificationValidationError,
    UnsupportedPromptError,
)


class PromptInterpreter:
    """
    Deterministic rule-based prompt interpreter for supported 3D object families.
    """

    OBJECT_PATTERNS: List[Tuple[str, str, List[str]]] = [
        # Hierarchical Robotics & Machinery (matched before generic sub-components like 'camera')
        ("inspection_robot", "robotics", [
            r"\binspection\s+robot\b", r"\bindustrial\s+robot\b", r"\bautonomous\s+robot\b",
            r"\brover\b", r"\bmobile\s+robot\b", r"\brobot\b",
        ]),
        ("cnc_machine", "machinery", [
            r"\bcnc\s+machine\b", r"\bcnc\s+router\b", r"\bcnc\s+mill\b",
            r"\bdesktop\s+cnc\b", r"\bmilling\s+machine\b", r"\bcnc\b",
        ]),
        ("printer_3d", "machinery", [
            r"\b3d\s+printer\b", r"\bdesktop\s+3d\s+printer\b", r"\bfdm\s+printer\b",
            r"\badditive\s+manufacturing\b", r"\b3d\s+printing\s+machine\b",
        ]),
        # Furniture
        ("desk_lamp", "furniture", [
            r"\bdesk\s+lamp\b", r"\breading\s+lamp\b", r"\btable\s+lamp\b",
            r"\btask\s+lamp\b", r"\bstudy\s+lamp\b", r"\barchitect\s+lamp\b",
            r"\blampshade\b", r"\blamp\b",
        ]),
        ("dining_chair", "furniture", [
            r"\bdining\s+chair\b", r"\bwooden\s+chair\b", r"\bkitchen\s+chair\b",
            r"\boffice\s+chair\b", r"\barmchair\b", r"\bchair\b",
        ]),
        ("office_desk", "furniture", [
            r"\boffice\s+desk\b", r"\bwriting\s+desk\b", r"\bcomputer\s+desk\b",
            r"\bwork\s+desk\b", r"\bworkstation\s+desk\b", r"\bstudy\s+table\b", r"\bdesk\b",
        ]),
        ("coffee_table", "furniture", [
            r"\bcoffee\s+table\b", r"\bside\s+table\b", r"\bend\s+table\b",
            r"\bcocktail\s+table\b", r"\bliving\s+room\s+table\b", r"\btable\b",
        ]),
        # Electronics
        ("headphones", "electronics", [
            r"\bover[-\s]?ear\s+headphones\b", r"\bwireless\s+headphones\b",
            r"\bstudio\s+headphones\b", r"\bheadphones\b", r"\bheadset\b", r"\bearphones\b",
        ]),
        ("bluetooth_speaker", "electronics", [
            r"\bbluetooth\s+speaker\b", r"\bwireless\s+speaker\b", r"\bsmart\s+speaker\b",
            r"\bportable\s+speaker\b", r"\bsoundbar\b", r"\bspeaker\b",
        ]),
        ("dslr_camera", "electronics", [
            r"\bdslr\s+camera\b", r"\bdigital\s+camera\b", r"\bmirrorless\s+camera\b",
            r"\bslr\s+camera\b", r"\bcamera\b",
        ]),
        ("wifi_router", "electronics", [
            r"\bwi[-\s]?fi\s+router\b", r"\bwifi\s+router\b", r"\bwireless\s+router\b",
            r"\bnetwork\s+router\b", r"\binternet\s+router\b", r"\brouter\b",
        ]),
        # Vehicles
        ("quadrotor_drone", "vehicles", [
            r"\bquadrotor\s+drone\b", r"\bquadcopter\b", r"\bquadrotor\b",
            r"\bcamera\s+drone\b", r"\bsurveillance\s+drone\b", r"\buav\b", r"\bdrone\b",
        ]),
        ("compact_car", "vehicles", [
            r"\bcompact\s+car\b", r"\bsports\s+car\b", r"\bsedan\b",
            r"\bhatchback\b", r"\brace\s+car\b", r"\bcoupe\b", r"\bautomobile\b", r"\bcar\b",
        ]),
        ("motorcycle", "vehicles", [
            r"\bmotorcycle\b", r"\bmotorbike\b", r"\bchopper\b",
            r"\bcruiser\s+bike\b", r"\bsportbike\b", r"\bscooter\b",
        ]),
        ("passenger_airplane", "vehicles", [
            r"\bpassenger\s+airplane\b", r"\bcommercial\s+(?:passenger\s+)?airplane\b",
            r"\bairliner\b", r"\bjetliner\b", r"\bairplane\b", r"\baeroplane\b",
            r"\baircraft\b", r"\bjet\b",
        ]),
        # Architecture
        ("observation_tower", "architecture", [
            r"\bobservation\s+tower\b", r"\bwatchtower\b", r"\blookout\s+tower\b",
            r"\bcontrol\s+tower\b", r"\bhabitat\s+tower\b", r"\bbell\s+tower\b", r"\btower\b",
        ]),
        ("suspension_bridge", "architecture", [
            r"\bsuspension\s+bridge\b", r"\bcable[-\s]?stayed\s+bridge\b", r"\bbridge\b",
        ]),
        ("commercial_building", "architecture", [
            r"\bcommercial\s+building\b", r"\boffice\s+building\b", r"\boffice\s+tower\b",
            r"\bskyscraper\b", r"\bhigh[-\s]?rise\b", r"\bapartment\s+building\b", r"\bbuilding\b",
        ]),
        ("residential_house", "architecture", [
            r"\bresidential\s+house\b", r"\bsuburban\s+house\b", r"\bfamily\s+house\b",
            r"\bcottage\b", r"\bbungalow\b", r"\bcabin\b", r"\bhouse\b", r"\bhome\b",
        ]),
        # Everyday objects
        ("bottle", "everyday", [
            r"\bwater\s+bottle\b", r"\binsulated\s+bottle\b", r"\bsports\s+bottle\b",
            r"\bspray\s+bottle\b", r"\bthermos\b", r"\bflask\b", r"\bbottle\b",
        ]),
        ("mug", "everyday", [
            r"\bcoffee\s+mug\b", r"\bceramic\s+mug\b", r"\btravel\s+mug\b",
            r"\btea\s+cup\b", r"\bcoffee\s+cup\b", r"\bmug\b",
        ]),
        ("backpack", "everyday", [
            r"\bbackpack\b", r"\brucksack\b", r"\bdaypack\b", r"\bhiking\s+pack\b",
        ]),
        ("wall_clock", "everyday", [
            r"\banalog\s+wall\s+clock\b", r"\bwall\s+clock\b", r"\banalog\s+clock\b",
            r"\bround\s+clock\b", r"\bclock\b",
        ]),
        # Legacy compatibility families
        ("crystal_cluster", "geology", [r"\bquartz\s+crystal\b", r"\bcrystal\s+cluster\b", r"\bcrystal\b", r"\bmineral\b"]),
        ("helmet", "equipment", [r"\bcyber\s+helmet\b", r"\btactical\s+helmet\b", r"\bhelmet\b"]),
    ]

    COLOR_MAP: Dict[str, Tuple[float, float, float]] = {
        "red": (0.76, 0.14, 0.16),
        "crimson": (0.68, 0.10, 0.14),
        "ruby": (0.72, 0.12, 0.18),
        "blue": (0.16, 0.36, 0.78),
        "navy": (0.10, 0.18, 0.42),
        "cobalt": (0.14, 0.32, 0.72),
        "cyan": (0.12, 0.74, 0.86),
        "green": (0.18, 0.54, 0.28),
        "emerald": (0.14, 0.58, 0.34),
        "olive": (0.34, 0.42, 0.22),
        "yellow": (0.88, 0.74, 0.18),
        "gold": (0.85, 0.68, 0.24),
        "golden": (0.85, 0.68, 0.24),
        "brass": (0.78, 0.62, 0.26),
        "orange": (0.88, 0.42, 0.14),
        "copper": (0.78, 0.44, 0.28),
        "bronze": (0.64, 0.42, 0.24),
        "purple": (0.48, 0.22, 0.68),
        "white": (0.88, 0.89, 0.91),
        "ivory": (0.90, 0.88, 0.82),
        "cream": (0.91, 0.87, 0.78),
        "black": (0.12, 0.13, 0.15),
        "charcoal": (0.22, 0.23, 0.26),
        "gray": (0.50, 0.52, 0.55),
        "grey": (0.50, 0.52, 0.55),
        "silver": (0.76, 0.78, 0.82),
        "aluminum": (0.74, 0.76, 0.80),
        "aluminium": (0.74, 0.76, 0.80),
        "chrome": (0.84, 0.86, 0.89),
        "brown": (0.44, 0.28, 0.16),
        "walnut": (0.34, 0.21, 0.12),
        "oak": (0.62, 0.45, 0.26),
        "tan": (0.72, 0.58, 0.40),
    }

    # Ordered from most specific material phrase to general
    MATERIAL_RULES: List[Tuple[str, str, float, float, float, Tuple[float, float, float]]] = [
        (r"\bbrushed\s+alumin(?:i)?um\b|\balumin(?:i)?um\b", "brushed_aluminium", 0.88, 0.28, 1.0, (0.76, 0.78, 0.82)),
        (r"\bstainless\s+steel\b|\bchrome\b", "stainless_steel", 0.92, 0.20, 1.0, (0.80, 0.82, 0.85)),
        (r"\bpainted\s+metal\b|\benamel(?:ed)?\s+metal\b", "painted_metal", 0.45, 0.30, 1.0, (0.65, 0.25, 0.22)),
        (r"\bbrushed\s+metal\b|\bbrass\b|\bcopper\b|\bbronze\b|\bgold\b", "metal", 0.86, 0.30, 1.0, (0.74, 0.72, 0.68)),
        (r"\bmetal\b|\bmetallic\b|\bsteel\b|\biron\b|\balloy\b|\btitanium\b", "metal", 0.78, 0.38, 1.0, (0.58, 0.60, 0.64)),
        (r"\bwood\b|\bwooden\b|\boak\b|\bwalnut\b|\btimber\b|\bpine\b|\bmahogany\b", "wood", 0.02, 0.68, 1.0, (0.54, 0.36, 0.20)),
        (r"\bceramic\b|\bporcelain\b|\bclay\b", "ceramic", 0.05, 0.22, 1.0, (0.88, 0.87, 0.84)),
        (r"\bfabric\b|\bcloth\b|\bcanvas\b|\bnylon\b|\bpadded\b|\bleather\b|\bmesh\b", "fabric", 0.0, 0.88, 1.0, (0.28, 0.32, 0.38)),
        (r"\bglass\b|\bquartz\b|\bcrystal\b", "glass", 0.08, 0.10, 0.38, (0.68, 0.86, 0.94)),
        (r"\bconcrete\b|\bstone\b|\bmarble\b|\bbrick\b|\bgranite\b", "concrete", 0.0, 0.86, 1.0, (0.58, 0.58, 0.56)),
        (r"\brubber\b|\bsilicone\b", "rubber", 0.0, 0.84, 1.0, (0.14, 0.15, 0.16)),
        (r"\bplastic\b|\bpolymer\b|\babs\b|\bacrylic\b", "plastic", 0.05, 0.48, 1.0, (0.34, 0.36, 0.40)),
    ]

    FINISH_RULES: List[Tuple[str, MaterialFinish]] = [
        (r"\btransparent\b|\btranslucent\b|\bclear\b|\bsee[-\s]?through\b", MaterialFinish.TRANSPARENT),
        (r"\bmatte\b|\bflat\b|\bsatin\b", MaterialFinish.MATTE),
        (r"\bglossy\b|\bshiny\b|\bpolished\b|\blacquered\b", MaterialFinish.GLOSSY),
        (r"\bmetallic\b|\bbrushed\b|\bchrome\b", MaterialFinish.METALLIC),
        (r"\brough\b|\btextured\b|\bgrainy\b", MaterialFinish.ROUGH),
        (r"\bsmooth\b|\bsleek\b", MaterialFinish.SMOOTH),
    ]

    UNIT_TO_METERS: Dict[str, float] = {
        "mm": 0.001,
        "millimeter": 0.001,
        "millimeters": 0.001,
        "millimetre": 0.001,
        "millimetres": 0.001,
        "cm": 0.01,
        "centimeter": 0.01,
        "centimeters": 0.01,
        "centimetre": 0.01,
        "centimetres": 0.01,
        "m": 1.0,
        "meter": 1.0,
        "meters": 1.0,
        "metre": 1.0,
        "metres": 1.0,
        "in": 0.0254,
        "inch": 0.0254,
        "inches": 0.0254,
        "ft": 0.3048,
        "foot": 0.3048,
        "feet": 0.3048,
    }

    SUPPORTED_FAMILIES: List[str] = [
        "desk_lamp", "dining_chair", "office_desk", "coffee_table",
        "headphones", "bluetooth_speaker", "dslr_camera", "wifi_router",
        "quadrotor_drone", "compact_car", "motorcycle", "passenger_airplane",
        "residential_house", "observation_tower", "suspension_bridge", "commercial_building",
        "bottle", "mug", "backpack", "wall_clock",
        "inspection_robot", "cnc_machine", "printer_3d",
    ]

    UNSUPPORTED_SUBJECT_PATTERNS: List[str] = [
        r"\bdog\b", r"\bcat\b", r"\bhorse\b", r"\bdragon\b", r"\bhuman\b", r"\bperson\b",
        r"\bportrait\b", r"\bface\b", r"\btrees?\b", r"\bforest\b", r"\bcreature\b",
        r"\bmonster\b", r"\bcharacter\b", r"\banimal\b", r"\bflower\b",
    ]

    SHAPE_DESCRIPTOR_PATTERNS: List[Tuple[str, str]] = [
        (r"\bcurved\b|\barched\b", "curved"),
        (r"\bround(?:ed)?\b|\bcircular\b", "rounded"),
        (r"\bcylindrical\b", "cylindrical"),
        (r"\bconical\b|\bcone[-\s]?shaped\b", "conical"),
        (r"\brectangular\b|\bsquare\b", "rectangular"),
        (r"\bweighted\b|\bheavy\b", "weighted"),
        (r"\badjustable\b|\barticulated\b", "articulated"),
        (r"\bslender\b|\bslim\b|\bthin\b", "slender"),
        (r"\bcompact\b|\bsmall\b|\bmini\b", "compact"),
        (r"\btall\b", "tall"),
        (r"\bwide\b", "wide"),
        (r"\bpadded\b|\bcushioned\b", "padded"),
        (r"\bminimalist\b|\bsimple\b", "minimalist"),
        (r"\bindustrial\b", "industrial"),
        (r"\bcrenellated\b", "crenellated"),
    ]

    @classmethod
    def supported_object_names(cls) -> List[str]:
        return list(cls.SUPPORTED_FAMILIES)

    @classmethod
    def interpret(
        cls,
        prompt: str,
        style: str = "realistic",
        poly_budget: str = "medium",
        symmetry: bool = False,
        raise_on_unsupported: bool = False,
    ) -> ObjectSpecification:
        """
        Deterministically parses a natural-language prompt into a structured ObjectSpecification.
        """
        cleaned = " ".join((prompt or "").split())
        lower = cleaned.lower()

        if len(cleaned) < 2:
            spec = ObjectSpecification(
                object_name="unsupported",
                category="unsupported",
                prompt=cleaned,
                style=style,
                poly_budget=poly_budget,
                complexity=poly_budget,
                symmetry=symmetry,
                is_supported=False,
                unsupported_reason="Prompt is too short to identify a 3D object.",
                supported_families=cls.SUPPORTED_FAMILIES,
                confidence=0.0,
            )
            if raise_on_unsupported:
                raise UnsupportedPromptError(cleaned, spec.unsupported_reason or "", cls.SUPPORTED_FAMILIES)
            return spec

        object_name, category, confidence, matched_phrase = cls._match_object(lower)

        if object_name is None:
            reason = (
                "No supported procedural object family matched this prompt. "
                "PolyGen GEM-02 supports deterministic multi-component synthesis for "
                "furniture, electronics, vehicles, architecture, and everyday objects listed below."
            )
            spec = ObjectSpecification(
                object_name="unsupported",
                category="unsupported",
                prompt=cleaned,
                style=style,
                poly_budget=poly_budget,
                complexity=poly_budget,
                symmetry=symmetry,
                is_supported=False,
                unsupported_reason=reason,
                supported_families=cls.SUPPORTED_FAMILIES,
                confidence=0.0,
                notes=["Explicitly rejected unsupported prompt instead of falling back to an unrelated preset."],
            )
            if raise_on_unsupported:
                raise UnsupportedPromptError(cleaned, reason, cls.SUPPORTED_FAMILIES)
            return spec

        dim_constraints = cls._extract_dimensions(lower)
        primary_mat, secondary_mat, mat_meta = cls._extract_materials(lower, object_name, style)
        features = cls._extract_features(lower, object_name)
        shapes = cls._extract_shapes(lower)
        orientation = cls._extract_orientation(lower, object_name)
        complexity = cls._resolve_complexity(lower, poly_budget)

        interpreted_features = {
            "matched_phrase": matched_phrase,
            "object_name": object_name,
            "category": category,
            "materials_detected": mat_meta["materials_detected"],
            "finish_detected": primary_mat.finish.value,
            "color_detected": primary_mat.color_name,
            "dimensions_detected": dim_constraints.raw_expressions,
            "shape_descriptors": shapes,
            "orientation": orientation,
            "complexity": complexity,
            "feature_flags": {k: v for k, v in features.items() if v},
        }

        return ObjectSpecification(
            object_name=object_name,
            category=category,
            prompt=cleaned,
            style=style,
            poly_budget=poly_budget,
            complexity=complexity,
            orientation=orientation,
            symmetry=symmetry,
            is_supported=True,
            supported_families=cls.SUPPORTED_FAMILIES,
            confidence=confidence,
            dimensions=dim_constraints,
            primary_material=primary_mat,
            secondary_material=secondary_mat,
            shape_descriptors=shapes,
            feature_flags=features,
            interpreted_features=interpreted_features,
            notes=[f"Matched '{object_name}' via phrase '{matched_phrase}' (complexity={complexity})."],
        )

    @classmethod
    def _match_object(cls, lower: str) -> Tuple[Optional[str], str, float, str]:
        best_match: Optional[Tuple[str, str, int, float, str]] = None
        for obj_name, category, patterns in cls.OBJECT_PATTERNS:
            for idx, pat in enumerate(patterns):
                m = re.search(pat, lower)
                if m:
                    phrase = m.group(0)
                    specificity = len(phrase.split()) * 10 - idx
                    conf = 0.98 if idx == 0 else max(0.78, 0.95 - idx * 0.03)
                    if best_match is None or specificity > best_match[2]:
                        best_match = (obj_name, category, specificity, conf, phrase)
                    break

        if best_match is not None:
            return best_match[0], best_match[1], best_match[3], best_match[4]

        for pat in cls.UNSUPPORTED_SUBJECT_PATTERNS:
            if re.search(pat, lower):
                return None, "unsupported", 0.0, ""

        return None, "unsupported", 0.0, ""

    @classmethod
    def _extract_dimensions(cls, lower: str) -> DimensionConstraints:
        """
        Parses natural-language measurements (cm, mm, m, metres, inches, ft) and aspect ratios.
        Rejects negative/zero values cleanly with SpecificationValidationError.
        """
        # Detect explicit negative dimensions like "-10 cm"
        neg_m = re.search(r"-\s*\d+(?:\.\d+)?\s*(?:mm|cm|m|meters?|metres?|in|inch|inches|ft|feet|foot)\b", lower)
        if neg_m:
            raise SpecificationValidationError(f"Invalid negative dimension '{neg_m.group(0)}' in prompt.")

        unit_pat = "|".join(sorted(cls.UNIT_TO_METERS.keys(), key=len, reverse=True))
        axis_pat = r"(tall|high|height|wide|width|long|length|deep|depth|diameter|across)"
        dim_regex = re.compile(
            rf"\b(\d+(?:\.\d+)?)\s*[-]?\s*({unit_pat})\b(?:\s+(?:in\s+)?{axis_pat}\b)?",
            re.IGNORECASE,
        )

        kwargs: Dict[str, Any] = {}
        raw_exprs: List[str] = []
        unit_src: Optional[str] = None

        for m in dim_regex.finditer(lower):
            val = float(m.group(1))
            unit = m.group(2).lower()
            axis = (m.group(3) or "").lower()
            meters = val * cls.UNIT_TO_METERS[unit]
            unit_src = unit
            raw_exprs.append(m.group(0).strip())

            if axis in {"tall", "high", "height"}:
                kwargs["target_height"] = meters
            elif axis in {"wide", "width", "across"}:
                kwargs["target_width"] = meters
            elif axis in {"long", "length", "deep", "depth"}:
                kwargs["target_depth"] = meters
            elif axis == "diameter":
                kwargs["target_diameter"] = meters
            else:
                # Default to height if no axis qualifier given
                kwargs.setdefault("target_height", meters)

        # Aspect ratio e.g. "3:1 aspect ratio" or "2:1 ratio"
        ar_m = re.search(r"\b(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*(?:aspect\s*)?ratio\b", lower)
        if ar_m:
            a, b = float(ar_m.group(1)), float(ar_m.group(2))
            kwargs["aspect_ratio"] = (a, b)
            raw_exprs.append(ar_m.group(0).strip())

        return DimensionConstraints(
            target_height=kwargs.get("target_height"),
            target_width=kwargs.get("target_width"),
            target_depth=kwargs.get("target_depth"),
            target_diameter=kwargs.get("target_diameter"),
            aspect_ratio=kwargs.get("aspect_ratio"),
            unit_source=unit_src,
            raw_expressions=raw_exprs,
        )

    @classmethod
    def _extract_materials(
        cls, lower: str, object_name: str, style: str
    ) -> Tuple[MaterialSpec, MaterialSpec, Dict[str, Any]]:
        family_defaults: Dict[str, Tuple[str, float, float, float, Tuple[float, float, float]]] = {
            "desk_lamp": ("metal", 0.72, 0.38, 1.0, (0.55, 0.58, 0.62)),
            "dining_chair": ("wood", 0.02, 0.68, 1.0, (0.54, 0.36, 0.20)),
            "office_desk": ("wood", 0.02, 0.62, 1.0, (0.52, 0.38, 0.24)),
            "coffee_table": ("wood", 0.02, 0.60, 1.0, (0.48, 0.32, 0.18)),
            "headphones": ("plastic", 0.12, 0.45, 1.0, (0.18, 0.20, 0.24)),
            "bluetooth_speaker": ("fabric", 0.05, 0.80, 1.0, (0.18, 0.20, 0.23)),
            "dslr_camera": ("metal", 0.45, 0.48, 1.0, (0.14, 0.15, 0.17)),
            "wifi_router": ("plastic", 0.08, 0.45, 1.0, (0.18, 0.19, 0.22)),
            "quadrotor_drone": ("plastic", 0.25, 0.42, 1.0, (0.22, 0.25, 0.29)),
            "compact_car": ("painted_metal", 0.65, 0.28, 1.0, (0.22, 0.38, 0.68)),
            "motorcycle": ("stainless_steel", 0.80, 0.26, 1.0, (0.20, 0.22, 0.25)),
            "passenger_airplane": ("brushed_aluminium", 0.72, 0.28, 1.0, (0.86, 0.87, 0.90)),
            "residential_house": ("concrete", 0.0, 0.82, 1.0, (0.80, 0.77, 0.72)),
            "observation_tower": ("concrete", 0.05, 0.78, 1.0, (0.54, 0.54, 0.52)),
            "suspension_bridge": ("painted_metal", 0.60, 0.48, 1.0, (0.68, 0.24, 0.18)),
            "commercial_building": ("glass", 0.35, 0.20, 0.85, (0.46, 0.58, 0.68)),
            "bottle": ("stainless_steel", 0.82, 0.26, 1.0, (0.72, 0.76, 0.80)),
            "mug": ("ceramic", 0.05, 0.24, 1.0, (0.88, 0.87, 0.84)),
            "backpack": ("fabric", 0.0, 0.88, 1.0, (0.22, 0.28, 0.36)),
            "wall_clock": ("wood", 0.05, 0.55, 1.0, (0.36, 0.24, 0.16)),
            "crystal_cluster": ("glass", 0.10, 0.14, 0.55, (0.42, 0.78, 0.95)),
            "helmet": ("painted_metal", 0.40, 0.35, 1.0, (0.22, 0.26, 0.32)),
        }
        mat_cat, metallic, roughness, opacity, rgb = family_defaults.get(
            object_name, ("plastic", 0.1, 0.6, 1.0, (0.55, 0.58, 0.62))
        )

        detected_mats: List[str] = []
        for pat, cat, m_val, r_val, op_val, def_rgb in cls.MATERIAL_RULES:
            if re.search(pat, lower):
                if not detected_mats:
                    mat_cat = cat
                    metallic = m_val
                    roughness = r_val
                    opacity = op_val
                    rgb = def_rgb
                detected_mats.append(cat)

        # Finish modifier
        finish = MaterialFinish.DEFAULT
        for fpat, fenum in cls.FINISH_RULES:
            if re.search(fpat, lower):
                finish = fenum
                break

        if finish == MaterialFinish.MATTE:
            roughness = max(roughness, 0.75)
            metallic = min(metallic, 0.35)
        elif finish == MaterialFinish.GLOSSY:
            roughness = min(roughness, 0.16)
        elif finish == MaterialFinish.METALLIC:
            metallic = max(metallic, 0.82)
            roughness = min(roughness, 0.32)
        elif finish == MaterialFinish.TRANSPARENT:
            opacity = min(opacity, 0.38)
            roughness = min(roughness, 0.12)
        elif finish == MaterialFinish.ROUGH:
            roughness = max(roughness, 0.85)
        elif finish == MaterialFinish.SMOOTH:
            roughness = min(roughness, 0.28)

        # Color override
        color_name = None
        for cname, crgb in cls.COLOR_MAP.items():
            if re.search(rf"\b{re.escape(cname)}\b", lower):
                color_name = cname
                rgb = crgb
                break

        if style.lower() in {"scifi", "cyberpunk"}:
            metallic = max(metallic, 0.4)
            roughness = min(roughness, 0.45)

        primary = MaterialSpec(
            name=f"{object_name}_{mat_cat}",
            category=mat_cat,
            finish=finish,
            color_name=color_name,
            base_color_rgb=rgb,
            metallic=metallic,
            roughness=roughness,
            opacity=opacity,
        )

        sec_rgb = (
            max(0.08, rgb[0] * 0.38),
            max(0.08, rgb[1] * 0.38),
            max(0.08, rgb[2] * 0.38),
        )
        if object_name in {"wall_clock", "dslr_camera", "residential_house"}:
            sec_rgb = (0.16, 0.17, 0.19)
        secondary = MaterialSpec(
            name=f"{object_name}_accent",
            category="metal" if mat_cat != "metal" else "rubber",
            base_color_rgb=sec_rgb,
            metallic=0.65 if mat_cat != "fabric" else 0.15,
            roughness=0.38,
            opacity=1.0,
        )
        return primary, secondary, {"materials_detected": detected_mats or [mat_cat]}

    @classmethod
    def _extract_features(cls, lower: str, object_name: str) -> Dict[str, Any]:
        features: Dict[str, Any] = {}
        features["curved"] = bool(re.search(r"\b(curved|arched|rounded|articulated|adjustable|ergonomic|gooseneck)\b", lower))
        features["round_base"] = bool(re.search(r"\b(round|circular)\s+(?:weighted\s+)?(base|bottom)\b", lower))
        features["weighted_base"] = bool(re.search(r"\bweighted\b", lower))
        features["conical_shade"] = bool(re.search(r"\b(conical|cone[-\s]?shaped)\b", lower))
        features["drawers"] = 2 if re.search(r"\btwo\s+drawers?\b", lower) else (1 if re.search(r"\bdrawers?\b", lower) else 0)
        features["armrests"] = bool(re.search(r"\barmrests?\b", lower))
        features["spoiler"] = bool(re.search(r"\bspoiler\b", lower))
        features["porch"] = bool(re.search(r"\bporch\b", lower))
        features["pitched_roof"] = bool(re.search(r"\bpitched\s+roof\b|\bgable\b", lower))
        features["antennas"] = 4 if re.search(r"\bfour\s+antennas?\b", lower) else 2
        features["rotors"] = 4
        if re.search(r"\bsix\s+wheels?\b", lower):
            features["wheels"] = 6
        elif re.search(r"\btwo\s+wheels?\b", lower) or object_name == "motorcycle":
            features["wheels"] = 2
        else:
            features["wheels"] = 4
        features["handle"] = bool(re.search(r"\bhandle\b", lower)) or object_name == "mug"
        features["screw_cap"] = bool(re.search(r"\bscrew\s+cap\b|\bcap\b|\blid\b", lower)) or object_name == "bottle"
        features["zoom_lens"] = bool(re.search(r"\bzoom\s+lens\b|\btelephoto\b", lower))
        features["open_angle"] = 110.0 if re.search(r"\b110\b", lower) else 105.0
        return features

    @classmethod
    def _extract_shapes(cls, lower: str) -> List[str]:
        found: List[str] = []
        for pat, label in cls.SHAPE_DESCRIPTOR_PATTERNS:
            if re.search(pat, lower) and label not in found:
                found.append(label)
        return found

    @classmethod
    def _extract_orientation(cls, lower: str, object_name: str) -> str:
        if re.search(r"\bwall[-\s]?mounted\b|\bhanging\b", lower) or object_name == "wall_clock":
            return "wall_mounted"
        if re.search(r"\bhorizontal\b|\blying\s+flat\b|\bflat\b", lower):
            return "horizontal"
        if re.search(r"\bangled\b|\btilted\b|\bslanted\b", lower):
            return "angled"
        return "upright"

    @classmethod
    def _resolve_complexity(cls, lower: str, poly_budget: str) -> str:
        budget = poly_budget.lower() if poly_budget else "medium"
        if budget in {"low", "high"}:
            return budget
        if re.search(r"\b(high[-\s]?detail|intricate|complex|detailed|deluxe)\b", lower):
            return "high"
        if re.search(r"\b(simple|low[-\s]?poly|basic)\b", lower):
            return "low"
        return "medium"
