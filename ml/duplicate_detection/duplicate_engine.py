"""
CivicPulse AI Component 2 — Multimodal AI Duplicate Detection & Issue Consolidation Engine
Combines:
1. Image Content / Visual Similarity (Perceptual Hash pHash + Color/Spatial Features)
2. Semantic Text Similarity (Token Jaccard + Character N-Gram + Difflib + Civic Synonyms)
3. Haversine GPS Proximity with robust coordinate extraction (top-level and nested location)
4. Administrative Hierarchy Matching (District & Village Match)
5. Landmark & Address Context Similarity
6. AI Severity & Context Consistency

Safeguards:
- Different departments/categories strictly rejected (DIFFERENT_DEPARTMENT).
- Different districts capped/penalized (DIFFERENT_DISTRICT).
- Far GPS distances (>1km) capped at 0.35 (FAR_LOCATION).
- Close GPS alone without text/image similarity will NEVER merge (prevents false merges of separate nearby civic issues).
"""

import os
import sys
import json
import math
import re
import difflib
import numpy as np
from PIL import Image

CIVIC_SYNONYM_GROUPS = [
    (r"\b(potholes?|craters?|sinkholes?|road\s*damage|damaged\s*roads?|broken\s*roads?|bad\s*roads?|asphalt\s*damage|broken\s*pavement|road\s*patch|pavement\s*cracks?)\b", "civic_road_damage"),
    (r"\b(garbage|trash|waste|rubbish|dump|litter|solid\s*waste|uncollected\s*waste|dustbin\s*overflow)\b", "civic_garbage_waste"),
    (r"\b(sewers?|sewage|drainage|gutters?|drains?|drain\s*water|clogged\s*drain|stinking\s*drain|waste\s*water)\b", "civic_drainage_overflow"),
    (r"\b(pipe\s*burst|pipeline\s*burst|water\s*leak|water\s*leakage|drinking\s*water|water\s*pipe|water\s*supply\s*cutoff|main\s*burst)\b", "civic_water_leak"),
    (r"\b(streetlights?|street\s*lights?|street\s*lamps?|lamps?|light\s*pole|dark\s*street|unlit\s*street|dark\s*road|dark\s*area)\b", "civic_street_light"),
    (r"\b(bus\s*stops?|bus\s*stands?|bus\s*terminals?|bus\s*shelters?)\b", "civic_bus_stop"),
    (r"\b(school|college|campus|university)\b", "civic_education_gate"),
    (r"\b(junction|cross\s*roads?|intersection|main\s*road|signal)\b", "civic_traffic_junction"),
]

def normalize_civic_text(text):
    if not text:
        return ""
    cleaned = re.sub(r"[^\w\s]", " ", str(text).lower()).strip()
    for pattern, canonical in CIVIC_SYNONYM_GROUPS:
        cleaned = re.sub(pattern, canonical, cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()

def extract_coordinates(comp):
    if not isinstance(comp, dict):
        return None, None
    # 1. Top-level keys
    lat = comp.get("lat")
    lng = comp.get("lng")
    if lat is None:
        lat = comp.get("latitude")
    if lng is None:
        lng = comp.get("longitude")

    # 2. Nested location dict
    loc = comp.get("location")
    if isinstance(loc, dict):
        if lat is None:
            lat = loc.get("lat") if loc.get("lat") is not None else loc.get("latitude")
        if lng is None:
            lng = loc.get("lng") if loc.get("lng") is not None else loc.get("longitude")

    try:
        if lat is not None and lng is not None:
            lat_f = float(lat)
            lng_f = float(lng)
            if -90.0 <= lat_f <= 90.0 and -180.0 <= lng_f <= 180.0:
                return lat_f, lng_f
    except (ValueError, TypeError):
        pass
    return None, None

def extract_location_meta(comp):
    if not isinstance(comp, dict):
        return "", "", ""
    district = comp.get("district")
    village = comp.get("village")
    landmark = comp.get("landmark")
    loc = comp.get("location")
    if isinstance(loc, dict):
        district = district or loc.get("district")
        village = village or loc.get("village")
        landmark = landmark or loc.get("landmark") or loc.get("address") or loc.get("ward")
    return (
        str(district).strip().lower() if district else "",
        str(village).strip().lower() if village else "",
        str(landmark).strip().lower() if landmark else "",
    )

class MultimodalDuplicateEngine:
    def __init__(self, config=None):
        self.config = config or {
            "location_radius_meters": 100.0,
            "max_location_distance_meters": 1000.0,
            "weights": {
                "text": 0.30,
                "location": 0.45,
                "image": 0.25,
            },
            "weights_no_image": {
                "text": 0.45,
                "location": 0.55,
                "image": 0.0,
            },
            "high_confidence_threshold": 0.75,
            "medium_confidence_threshold": 0.50,
        }

    # 1. Haversine Geographic Distance (Meters)
    def calculate_haversine_distance(self, lat1, lng1, lat2, lng2):
        if lat1 is None or lng1 is None or lat2 is None or lng2 is None:
            return None

        R = 6371000.0  # Earth radius in meters
        phi1 = math.radians(lat1)
        phi2 = math.radians(lat2)
        delta_phi = math.radians(lat2 - lat1)
        delta_lambda = math.radians(lng2 - lng1)

        a = (
            math.sin(delta_phi / 2.0) ** 2
            + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
        )
        c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
        return R * c

    def calculate_location_similarity(self, lat1, lng1, lat2, lng2):
        dist_m = self.calculate_haversine_distance(lat1, lng1, lat2, lng2)
        if dist_m is None:
            return 0.5  # Neutral fallback if coordinates missing

        radius_m = self.config["location_radius_meters"]
        max_m = self.config["max_location_distance_meters"]

        if dist_m <= radius_m:
            return 1.0
        elif dist_m >= max_m:
            return 0.0
        else:
            decay = math.exp(-(dist_m - radius_m) / 300.0)
            return max(0.0, round(decay, 4))

    # 2. Text Semantic Similarity (Token Overlap + Char N-Gram + Sequence Ratio + Civic Synonyms)
    def tokenize(self, text):
        if not text:
            return []
        text_clean = re.sub(r"[^\w\s]", " ", str(text).lower())
        return [w for w in text_clean.split() if len(w) >= 2]

    def _calc_raw_text_similarity(self, t1_clean, t2_clean):
        if not t1_clean or not t2_clean:
            return 0.0
        if t1_clean == t2_clean:
            return 1.0

        tokens1 = set([w for w in t1_clean.split() if len(w) >= 2])
        tokens2 = set([w for w in t2_clean.split() if len(w) >= 2])
        if not tokens1 or not tokens2:
            return 0.0

        intersection = len(tokens1.intersection(tokens2))
        union = len(tokens1.union(tokens2))
        jaccard = intersection / float(union) if union > 0 else 0.0

        seq_ratio = difflib.SequenceMatcher(None, t1_clean, t2_clean).ratio()

        def char_ngrams(s, n=3):
            if len(s) < n:
                return set([s])
            return set([s[i : i + n] for i in range(len(s) - n + 1)])

        ng1 = char_ngrams(t1_clean)
        ng2 = char_ngrams(t2_clean)
        ng_intersect = len(ng1.intersection(ng2))
        ng_union = len(ng1.union(ng2))
        char_sim = ng_intersect / float(ng_union) if ng_union > 0 else 0.0

        return 0.50 * seq_ratio + 0.30 * char_sim + 0.20 * jaccard

    def calculate_text_similarity(self, text1, text2):
        if not text1 or not text2:
            return 0.0

        raw1 = re.sub(r"[^\w\s]", " ", str(text1).lower()).strip()
        raw2 = re.sub(r"[^\w\s]", " ", str(text2).lower()).strip()

        if not raw1 or not raw2:
            return 0.0

        if raw1 == raw2:
            return 1.0

        sim_raw = self._calc_raw_text_similarity(raw1, raw2)

        norm1 = normalize_civic_text(raw1)
        norm2 = normalize_civic_text(raw2)
        sim_norm = self._calc_raw_text_similarity(norm1, norm2) if (norm1 != raw1 or norm2 != raw2) else sim_raw

        return round(float(max(sim_raw, sim_norm)), 4)

    # 3. Image Similarity (Content Visual Similarity: pHash + Color Distribution)
    def calculate_image_similarity(self, img_path_or_url1, img_path_or_url2):
        if not img_path_or_url1 or not img_path_or_url2:
            return None

        # Exact match (same URL, path, or base64 data)
        if img_path_or_url1 == img_path_or_url2:
            return 1.0

        # Try loading images if paths exist or are base64 / data URLs
        try:
            img1 = None
            img2 = None

            if isinstance(img_path_or_url1, str) and os.path.exists(img_path_or_url1):
                img1 = Image.open(img_path_or_url1)
            elif isinstance(img_path_or_url1, str) and img_path_or_url1.startswith("data:image"):
                import base64
                import io
                header, encoded = img_path_or_url1.split(",", 1)
                img1 = Image.open(io.BytesIO(base64.b64decode(encoded)))

            if isinstance(img_path_or_url2, str) and os.path.exists(img_path_or_url2):
                img2 = Image.open(img_path_or_url2)
            elif isinstance(img_path_or_url2, str) and img_path_or_url2.startswith("data:image"):
                import base64
                import io
                header, encoded = img_path_or_url2.split(",", 1)
                img2 = Image.open(io.BytesIO(base64.b64decode(encoded)))

            if img1 is not None and img2 is not None:
                # 1. Perceptual Average Hash (8x8 grayscale)
                g1 = img1.convert("L").resize((8, 8), Image.Resampling.LANCZOS)
                g2 = img2.convert("L").resize((8, 8), Image.Resampling.LANCZOS)
                a1 = np.array(g1.getdata())
                a2 = np.array(g2.getdata())
                h1 = a1 > a1.mean()
                h2 = a2 > a2.mean()
                diff = np.sum(h1 != h2)
                phash_sim = 1.0 - (diff / 64.0)

                # 2. Color Distribution Similarity (RGB 8-bin histograms)
                c1 = img1.convert("RGB").resize((32, 32), Image.Resampling.BILINEAR)
                c2 = img2.convert("RGB").resize((32, 32), Image.Resampling.BILINEAR)
                arr_c1 = np.array(c1)
                arr_c2 = np.array(c2)

                hist1, _ = np.histogramdd(arr_c1.reshape(-1, 3), bins=(8, 8, 8), range=[(0, 256), (0, 256), (0, 256)])
                hist2, _ = np.histogramdd(arr_c2.reshape(-1, 3), bins=(8, 8, 8), range=[(0, 256), (0, 256), (0, 256)])
                v1 = hist1.flatten() / (hist1.sum() + 1e-7)
                v2 = hist2.flatten() / (hist2.sum() + 1e-7)
                dot = np.dot(v1, v2)
                norm1 = np.linalg.norm(v1)
                norm2 = np.linalg.norm(v2)
                color_sim = dot / (norm1 * norm2 + 1e-7)

                combined_img = 0.60 * phash_sim + 0.40 * color_sim
                return round(float(np.clip(combined_img, 0.0, 1.0)), 4)
        except Exception:
            pass

        # String filename similarity heuristic if images are reference strings
        s1 = str(img_path_or_url1).strip().lower()
        s2 = str(img_path_or_url2).strip().lower()
        if s1 == s2:
            return 1.0

        base1 = os.path.basename(s1).split("?")[0]
        base2 = os.path.basename(s2).split("?")[0]
        if base1 and base1 == base2:
            return 1.0

        return 0.5  # Neutral fallback when image strings cannot be verified on disk

    # 4. Multimodal Fusion Score Computation
    def evaluate_pair(self, comp1, comp2):
        # 1. Category / Department Safeguard
        cat1 = comp1.get("categoryId") or comp1.get("departmentId")
        cat2 = comp2.get("categoryId") or comp2.get("departmentId")
        if cat1 and cat2 and str(cat1).strip().lower() != str(cat2).strip().lower():
            return {
                "fusedScore": 0.0,
                "textSimilarity": 0.0,
                "locationSimilarity": 0.0,
                "imageSimilarity": 0.0,
                "distanceMeters": None,
                "villageMatch": False,
                "districtMatch": False,
                "landmarkSimilarity": 0.0,
                "severitySimilarity": 0.0,
                "decision": "DIFFERENT_DEPARTMENT",
                "isDuplicate": False,
                "isPossibleDuplicate": False,
            }

        # 2. Location Coordinates & Distance (robust extraction from comp or comp.location)
        lat1, lng1 = extract_coordinates(comp1)
        lat2, lng2 = extract_coordinates(comp2)
        dist_m = self.calculate_haversine_distance(lat1, lng1, lat2, lng2)
        loc_sim = self.calculate_location_similarity(lat1, lng1, lat2, lng2)

        # 3. Administrative Meta (District, Village, Landmark)
        dist1, vil1, land1 = extract_location_meta(comp1)
        dist2, vil2, land2 = extract_location_meta(comp2)

        district_match = (dist1 == dist2) if (dist1 and dist2) else None
        village_match = (vil1 == vil2) if (vil1 and vil2) else None

        landmark_sim = 0.5
        if land1 and land2:
            landmark_sim = self.calculate_text_similarity(land1, land2)

        # 4. Text Similarity
        txt1 = f"{comp1.get('title', '')} {comp1.get('description', '')}".strip()
        txt2 = f"{comp2.get('title', '')} {comp2.get('description', '')}".strip()
        text_sim = self.calculate_text_similarity(txt1, txt2)

        # 5. Image Similarity
        img1 = None
        img2 = None
        m1 = comp1.get("mediaUrls") or comp1.get("media_urls") or []
        m2 = comp2.get("mediaUrls") or comp2.get("media_urls") or []
        if isinstance(m1, list) and len(m1) > 0:
            img1 = m1[0]
        elif isinstance(m1, str):
            img1 = m1
        if isinstance(m2, list) and len(m2) > 0:
            img2 = m2[0]
        elif isinstance(m2, str):
            img2 = m2

        img_sim = self.calculate_image_similarity(img1, img2)

        # 6. Severity / Context Similarity
        sev1 = str(comp1.get("severity") or comp1.get("aiSeverity") or "MEDIUM").upper()
        sev2 = str(comp2.get("severity") or comp2.get("aiSeverity") or "MEDIUM").upper()
        sev_order = {"LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}
        sev_rank1 = sev_order.get(sev1, 2)
        sev_rank2 = sev_order.get(sev2, 2)
        sev_diff = abs(sev_rank1 - sev_rank2)
        sev_sim = 1.0 if sev_diff == 0 else (0.75 if sev_diff == 1 else 0.40)

        # 7. Core Multimodal Fusion
        if img_sim is not None:
            w = self.config["weights"]
            fused = w.get("text", 0.30) * text_sim + w.get("location", 0.45) * loc_sim + w.get("image", 0.25) * img_sim
        else:
            w = self.config["weights_no_image"]
            fused = w.get("text", 0.45) * text_sim + w.get("location", 0.55) * loc_sim
            img_sim = 0.0

        # Contextual boosts / penalties:
        # Boost confidence when village/landmark explicitly match
        if village_match is True:
            fused = min(1.0, fused + 0.03)
        elif village_match is False and dist_m is not None and dist_m > 300.0:
            # Different village with noticeable distance -> penalize
            fused = max(0.0, fused - 0.12)

        if dist_m is not None and dist_m <= 25.0 and text_sim >= 0.35:
            fused = min(1.0, fused + 0.04)

        if landmark_sim >= 0.75:
            fused = min(1.0, fused + 0.02)

        # SAFEGUARD 1: If location distance is > 1km (loc_sim == 0), force duplicate to False regardless of text!
        if loc_sim == 0.0 and lat1 is not None and lat2 is not None:
            fused = min(fused, 0.35)

        # SAFEGUARD 2: District mismatch safeguard
        if district_match is False and (dist_m is None or dist_m > 500.0):
            fused = min(fused, 0.30)

        # SAFEGUARD 3: GPS Proximity Alone Safeguard:
        # Two different civic issues 30-50m apart (low text sim and no matching image) MUST NOT merge
        if loc_sim >= 0.9 and text_sim < 0.22 and (img_sim is None or img_sim < 0.30):
            fused = min(fused, 0.42)

        fused = round(float(np.clip(fused, 0.0, 1.0)), 4)

        decision = "LOW_CONFIDENCE"
        is_dup = False
        is_possible = False

        if fused >= self.config["high_confidence_threshold"]:
            decision = "HIGH_CONFIDENCE_DUPLICATE"
            is_dup = True
        elif fused >= self.config["medium_confidence_threshold"]:
            decision = "MEDIUM_CONFIDENCE_REVIEW"
            is_possible = True

        reason = (
            f"High multimodal confidence ({(fused * 100):.1f}%). Matched text, nearby GPS ({round(dist_m)}m if dist_m is not None else 'same zone'), and department context."
            if is_dup
            else (
                f"Medium confidence match ({(fused * 100):.1f}%). Flagged for officer review."
                if is_possible
                else "Low confidence match."
            )
        )

        return {
            "fusedScore": fused,
            "textSimilarity": text_sim,
            "locationSimilarity": loc_sim,
            "imageSimilarity": round(float(img_sim), 4) if img_sim is not None else 0.0,
            "distanceMeters": round(float(dist_m), 1) if dist_m is not None else None,
            "villageMatch": bool(village_match is True),
            "districtMatch": bool(district_match is True or (dist1 == "" and dist2 == "")),
            "landmarkSimilarity": round(float(landmark_sim), 4),
            "severitySimilarity": round(float(sev_sim), 4),
            "reason": reason,
            "decision": decision,
            "isDuplicate": is_dup,
            "isPossibleDuplicate": is_possible,
        }

    # 5. Candidate Match Finder (Canonical Master Resolution)
    def find_best_master_match(self, new_complaint, candidate_masters):
        if not candidate_masters:
            return None

        best_match = None
        best_eval = None
        max_score = -1.0

        for master in candidate_masters:
            eval_res = self.evaluate_pair(new_complaint, master)
            score = eval_res["fusedScore"]
            if (eval_res["isDuplicate"] or eval_res["isPossibleDuplicate"]) and score > max_score:
                max_score = score
                best_match = master
                best_eval = eval_res

        if not best_match:
            return None

        # Canonical Master ID Resolution
        canonical_master_id = best_match.get("masterComplaintId") or best_match.get("id")
        duplicate_group_id = best_match.get("duplicateGroupId") or f"GRP-{canonical_master_id}"

        return {
            "matchedMasterId": canonical_master_id,
            "duplicateGroupId": duplicate_group_id,
            "confidence": best_eval["fusedScore"],
            "signals": best_eval,
            "decision": best_eval["decision"],
            "isDuplicate": best_eval["isDuplicate"],
            "isPossibleDuplicate": best_eval["isPossibleDuplicate"],
        }
