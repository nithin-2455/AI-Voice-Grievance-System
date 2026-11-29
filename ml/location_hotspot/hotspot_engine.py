"""
CivicPulse AI Component 3 — Geospatial DBSCAN Location Hotspot Engine
Discovers geographic clusters of civic grievances using latitude/longitude spherical Haversine distance metric.
Supports Raw Citizen Reports mode vs Unique Master Issues mode, overall vs department-specific clustering,
temporal filtering, cluster centroid/radius calculations, and multi-factor prioritization scoring.
"""

import os
import sys
import math
from decimal import Decimal, ROUND_HALF_UP
import numpy as np
from sklearn.cluster import DBSCAN
from sklearn.metrics import silhouette_score, davies_bouldin_score, calinski_harabasz_score

EARTH_RADIUS_METERS = 6371000.0

def round_1dp(val: float) -> float:
    """Rounds float to 1 decimal place using standard ROUND_HALF_UP arithmetic."""
    try:
        return float(Decimal(str(round(float(val), 4))).quantize(Decimal('0.1'), rounding=ROUND_HALF_UP))
    except Exception:
        return round(float(val), 1)

class LocationHotspotEngine:
    def __init__(self, config=None):
        default_config = {
            "eps_meters": 350.0,            # Default geographic cluster radius in meters
            "min_samples": 3,               # Default minimum complaints per cluster
            "use_master_issues": True,      # True: Cluster on Master Issues, False: Cluster on Raw Reports
            "weights": {
                "master_issues": 0.35,
                "report_volume": 0.25,
                "severity": 0.25,
                "unresolved_ratio": 0.15
            }
        }
        self.config = {**default_config, **(config or {})}

    @staticmethod
    def haversine_distance_meters(lat1, lng1, lat2, lng2):
        """Calculates exact Haversine distance in meters between two lat/lng pairs."""
        if lat1 is None or lng1 is None or lat2 is None or lng2 is None:
            return None
        phi1 = math.radians(lat1)
        phi2 = math.radians(lat2)
        delta_phi = math.radians(lat2 - lat1)
        delta_lng = math.radians(lng2 - lng1)

        a = (math.sin(delta_phi / 2.0) ** 2 +
             math.cos(phi1) * math.cos(phi2) * math.sin(delta_lng / 2.0) ** 2)
        c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
        return EARTH_RADIUS_METERS * c

    def preprocess_complaints(self, complaints, mode="OVERALL", department=None, time_window="ALL_TIME"):
        """Validates coordinates and filters complaints by department and temporal window."""
        valid = []
        now_ms = None

        if time_window and time_window != "ALL_TIME":
            import time
            from datetime import datetime, timezone
            now_ms = time.time() * 1000.0
            window_ms_map = {
                "24h": 24 * 3600 * 1000.0,
                "7d": 7 * 86400 * 1000.0,
                "30d": 30 * 86400 * 1000.0,
            }
            max_age_ms = window_ms_map.get(time_window)

        for c in complaints:
            lat = c.get("lat") if c.get("lat") is not None else c.get("latitude")
            lng = c.get("lng") if c.get("lng") is not None else c.get("longitude")

            if (lat is None or lng is None) and isinstance(c.get("location"), dict):
                loc = c.get("location")
                if lat is None:
                    lat = loc.get("lat") if loc.get("lat") is not None else loc.get("latitude")
                if lng is None:
                    lng = loc.get("lng") if loc.get("lng") is not None else loc.get("longitude")

            if lat is None or lng is None:
                continue

            try:
                lat_f = float(lat)
                lng_f = float(lng)
            except (ValueError, TypeError):
                continue

            # Coordinate range check
            if not (-90.0 <= lat_f <= 90.0 and -180.0 <= lng_f <= 180.0):
                continue

            # Department / Category filtering
            if mode == "DEPARTMENT" and department and department != "all":
                dept_c = c.get("departmentId") or c.get("categoryId")
                if dept_c != department:
                    continue

            # Temporal filtering based on timestamp
            if time_window and time_window != "ALL_TIME" and max_age_ms is not None:
                created_val = c.get("createdAt") or c.get("submittedAt") or c.get("created_at")
                if created_val:
                    try:
                        if isinstance(created_val, (int, float)):
                            ts_ms = float(created_val)
                        else:
                            iso_str = str(created_val).replace("Z", "+00:00")
                            dt = datetime.fromisoformat(iso_str)
                            ts_ms = dt.timestamp() * 1000.0
                        if (now_ms - ts_ms) > max_age_ms:
                            continue
                    except Exception:
                        pass

            # Deduplication filter (if master issue mode enabled)
            if self.config.get("use_master_issues", True):
                is_master = c.get("isMasterIssue", True)
                is_dup = c.get("isDuplicate", False)
                # Include master issues or non-duplicate standalone issues
                if is_dup and not is_master:
                    continue

            # Attach normalized float lat/lng
            c_copy = dict(c)
            c_copy["lat_f"] = lat_f
            c_copy["lng_f"] = lng_f
            valid.append(c_copy)

        return valid

    def detect_hotspots(self, complaints, mode="OVERALL", department=None, time_window="ALL_TIME", eps_meters=None, min_samples=None):
        """Executes DBSCAN spatial clustering and extracts rich hotspot attributes."""
        from datetime import datetime, timezone
        eps_m = eps_meters or self.config.get("eps_meters", 350.0)
        min_pts = min_samples or self.config.get("min_samples", 3)

        valid_complaints = self.preprocess_complaints(complaints, mode=mode, department=department, time_window=time_window)

        if not valid_complaints or len(valid_complaints) < min_pts:
            return {
                "isAvailable": True,
                "isFallback": False,
                "engine": "PYTHON_DBSCAN",
                "model": "DBSCAN + Spherical Haversine Metric",
                "model_version": "3.2.0",
                "mode": mode,
                "department": department,
                "time_window": time_window,
                "eps_meters": eps_m,
                "configured_eps_meters": eps_m,
                "min_samples": min_pts,
                "configured_min_samples": min_pts,
                "total_valid_complaints": len(valid_complaints),
                "total_clusters": 0,
                "noise_count": len(valid_complaints),
                "noise_percentage": 100.0 if valid_complaints else 0.0,
                "total_citizen_reports_in_clusters": 0,
                "hotspots": [],
                "quality_metrics": None,
                "message": f"Insufficient spatial density to form geographic clusters ({len(valid_complaints)} valid complaint(s) < min_samples threshold of {min_pts}).",
                "generated_at": datetime.now(timezone.utc).isoformat()
            }

        # Convert lat/lng to radians for spherical Haversine DBSCAN
        coords_deg = np.array([[c["lat_f"], c["lng_f"]] for c in valid_complaints])
        coords_rad = np.radians(coords_deg)

        # Convert meters to radians for DBSCAN eps
        eps_rad = eps_m / EARTH_RADIUS_METERS

        db = DBSCAN(eps=eps_rad, min_samples=min_pts, metric="haversine").fit(coords_rad)
        labels = db.labels_

        unique_labels = set(labels)
        cluster_labels = [lbl for lbl in unique_labels if lbl != -1]
        noise_mask = (labels == -1)
        noise_count = int(np.sum(noise_mask))
        total_valid = len(valid_complaints)
        noise_pct = round((noise_count / float(total_valid)) * 100.0, 1) if total_valid > 0 else 0.0

        hotspots = []
        for cluster_id in cluster_labels:
            cluster_mask = (labels == cluster_id)
            cluster_items = [valid_complaints[i] for i in range(total_valid) if labels[i] == cluster_id]

            # 1. Centroid Lat/Lng
            cluster_lats = [item["lat_f"] for item in cluster_items]
            cluster_lngs = [item["lng_f"] for item in cluster_items]
            centroid_lat = round(float(np.mean(cluster_lats)), 6)
            centroid_lng = round(float(np.mean(cluster_lngs)), 6)

            # 2. Cluster Radius / Spread (Max distance from centroid to any cluster point)
            max_dist_m = 0.0
            for item in cluster_items:
                dist = self.haversine_distance_meters(centroid_lat, centroid_lng, item["lat_f"], item["lng_f"])
                if dist and dist > max_dist_m:
                    max_dist_m = dist
            max_dist_m = round(max_dist_m, 1)

            # 3. Report & Master Counts
            master_issue_count = len(cluster_items)
            total_reports = sum(item.get("reportCount", 1) or 1 for item in cluster_items)
            total_duplicates = sum(item.get("duplicateCount", 0) or 0 for item in cluster_items)

            # 4. Unique Citizen Count
            citizen_uids = set()
            for item in cluster_items:
                cid = item.get("citizenId") or item.get("userId") or item.get("citizen_id")
                if cid:
                    citizen_uids.add(str(cid))
                contributors = item.get("contributingCitizenIds") or item.get("citizenIds") or []
                if isinstance(contributors, list):
                    for c in contributors:
                        if c:
                            citizen_uids.add(str(c))
            has_citizen_data = len(citizen_uids) > 0
            unique_citizens = len(citizen_uids) if has_citizen_data else None

            # 5. Dominant Department & Category & Summaries
            dept_counts = {}
            cat_counts = {}
            severity_counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
            sla_risk_counts = {"breached": 0, "urgent": 0, "warning": 0, "normal": 0}
            severity_scores = []
            open_count = 0
            resolved_count = 0
            all_ids = []

            for item in cluster_items:
                dept = item.get("departmentName") or item.get("departmentId") or "General Municipal"
                cat = item.get("categoryId") or "other"
                st = item.get("status") or "SUBMITTED"
                sev = (item.get("severity") or "MEDIUM").upper()

                dept_counts[dept] = dept_counts.get(dept, 0) + 1
                cat_counts[cat] = cat_counts.get(cat, 0) + 1

                # Severity breakdown
                if sev == "CRITICAL":
                    severity_counts["critical"] += 1
                elif sev == "HIGH":
                    severity_counts["high"] += 1
                elif sev == "LOW":
                    severity_counts["low"] += 1
                else:
                    severity_counts["medium"] += 1

                # Severity score mapping
                sev_map = {"LOW": 25.0, "MEDIUM": 50.0, "HIGH": 75.0, "CRITICAL": 100.0}
                score = float(item.get("priorityScore") or sev_map.get(sev, 50.0))
                severity_scores.append(score)

                # SLA & Status analysis
                sla_pred = item.get("aiSlaPrediction") or {}
                risk_lvl = (sla_pred.get("riskLevel") or "").upper()
                is_breached = bool(sla_pred.get("predictedBreach") == 1 or item.get("slaBreached"))

                if is_breached:
                    sla_risk_counts["breached"] += 1
                elif risk_lvl == "HIGH":
                    sla_risk_counts["urgent"] += 1
                elif risk_lvl == "MEDIUM":
                    sla_risk_counts["warning"] += 1
                else:
                    sla_risk_counts["normal"] += 1

                if st in ["VERIFIED_RESOLVED", "CLOSED"]:
                    resolved_count += 1
                else:
                    open_count += 1

                item_id = item.get("id") or item.get("grievanceId")
                if item_id:
                    all_ids.append(str(item_id))

            dominant_dept = max(dept_counts.items(), key=lambda x: x[1])[0]
            dominant_cat = max(cat_counts.items(), key=lambda x: x[1])[0]
            avg_priority = round(float(np.mean(severity_scores)), 1)
            unresolved_ratio = (open_count / float(master_issue_count)) if master_issue_count > 0 else 0.0

            # 6. Multi-Factor Prioritization Score Calculation:
            # S = 0.35 * Density + 0.25 * Severity + 0.20 * SLA + 0.20 * Citizens
            # All 4 components normalized to [0, 100]

            # Density (0.35): Compactness + Master Volume
            compactness = (1.0 - min(1.0, max_dist_m / max(eps_m, 1.0))) * 50.0
            volume_score = min(50.0, (master_issue_count / 10.0) * 50.0)
            s_density = min(100.0, max(0.0, compactness + volume_score))

            # Severity (0.25): Average mapped severity / priority
            s_severity = min(100.0, max(0.0, avg_priority))

            # SLA Risk (0.20): Open issues ratio + Breached/High-risk proportion
            sla_risk_prop = (sla_risk_counts["breached"] * 1.0 + sla_risk_counts["urgent"] * 0.75 + sla_risk_counts["warning"] * 0.4) / float(master_issue_count)
            s_sla = min(100.0, max(0.0, (unresolved_ratio * 60.0) + (min(1.0, sla_risk_prop) * 40.0)))

            # Citizens (0.20): Distinct citizens count & duplicate volume
            citizen_metric = (unique_citizens if has_citizen_data else master_issue_count)
            duplicate_bonus = max(0, total_reports - master_issue_count)
            s_citizens = min(100.0, max(0.0, (citizen_metric / 10.0) * 80.0 + (min(5, duplicate_bonus) / 5.0) * 20.0))

            # Normalize components to 1 decimal place first to guarantee exact mathematical agreement
            density_comp = round_1dp(s_density)
            severity_comp = round_1dp(s_severity)
            sla_risk_comp = round_1dp(s_sla)
            citizens_comp = round_1dp(s_citizens)

            # Priority score is strictly computed from the 4 component values:
            # priority_score = 0.35 * density + 0.25 * severity + 0.20 * sla_risk + 0.20 * citizens
            priority_score = round_1dp(
                0.35 * density_comp +
                0.25 * severity_comp +
                0.20 * sla_risk_comp +
                0.20 * citizens_comp
            )
            priority_score = max(0.0, min(100.0, priority_score))

            # Severity tier label
            if priority_score >= 70.0:
                rank_label = "CRITICAL_HOTSPOT"
            elif priority_score >= 50.0:
                rank_label = "HIGH_CONCENTRATION"
            elif priority_score >= 30.0:
                rank_label = "MODERATE_CLUSTER"
            else:
                rank_label = "LOW_DENSITY"

            # Explainable AI summary description
            explanation = (
                f"Hotspot contains {master_issue_count} master issues within a {max_dist_m}m geographic radius "
                f"(configured DBSCAN radius: {int(eps_m)}m, min samples: {min_pts}). "
                f"Priority score {priority_score}/100 synthesized from {density_comp:.1f}% spatial density, "
                f"{severity_comp:.1f}% severity weight, {sla_risk_comp:.1f}% SLA backlog risk, and {citizens_comp:.1f}% citizen impact."
            )

            hotspots.append({
                "id": f"HOTSPOT-{cluster_id + 1:03d}",
                "hotspot_id": f"HOTSPOT-{cluster_id + 1:03d}",
                "cluster_id": f"HOTSPOT-{cluster_id + 1:03d}",
                "rank": 0, # Will be set after sorting
                "hotspot_rank": rank_label,
                "dominant_department": dominant_dept,
                "dominant_category": dominant_cat,
                "department": dominant_dept,
                "category": dominant_cat,
                "centroid": {
                    "latitude": centroid_lat,
                    "longitude": centroid_lng,
                    "lat": centroid_lat,
                    "lng": centroid_lng,
                },
                "centroid_lat": centroid_lat,
                "centroid_lng": centroid_lng,
                "cluster_radius_meters": max_dist_m,
                "radius_meters": max_dist_m,
                "configured_eps_meters": eps_m,
                "eps_meters": eps_m,
                "master_issue_count": master_issue_count,
                "total_report_count": total_reports,
                "total_reports": total_reports,
                "duplicate_count": total_duplicates,
                "unique_citizen_count": unique_citizens,
                "unique_citizens": unique_citizens,
                "open_count": open_count,
                "resolved_count": resolved_count,
                "unresolved_ratio": round(unresolved_ratio, 4),
                "priority_score": priority_score,
                "hotspot_score": priority_score,
                "average_priority_score": avg_priority,
                "priority_components": {
                    "density": density_comp,
                    "severity": severity_comp,
                    "sla": sla_risk_comp,
                    "sla_risk": sla_risk_comp,
                    "citizens": citizens_comp,
                },
                "severity_summary": severity_counts,
                "sla_risk_summary": sla_risk_counts,
                "clustered_grievance_ids": all_ids,
                "master_issue_ids": all_ids,
                "sample_complaint_ids": all_ids[:5],
                "complaint_ids": all_ids,
                "explanation": explanation
            })

        # Sort hotspots by priority_score descending and assign rank
        hotspots.sort(key=lambda h: h["priority_score"], reverse=True)
        for i, h in enumerate(hotspots):
            h["rank"] = i + 1

        # Calculate Clustering Quality Metrics if > 1 cluster and non-trivial points
        quality_metrics = None
        if len(cluster_labels) > 1 and total_valid > len(cluster_labels):
            try:
                non_noise_mask = (labels != -1)
                if np.sum(non_noise_mask) > len(set(labels[non_noise_mask])):
                    sil = silhouette_score(coords_rad[non_noise_mask], labels[non_noise_mask], metric="haversine")
                    db_idx = davies_bouldin_score(coords_deg[non_noise_mask], labels[non_noise_mask])
                    ch_idx = calinski_harabasz_score(coords_deg[non_noise_mask], labels[non_noise_mask])

                    quality_metrics = {
                        "silhouette_score": round(float(sil), 4),
                        "davies_bouldin_index": round(float(db_idx), 4),
                        "calinski_harabasz_index": round(float(ch_idx), 4)
                    }
            except Exception:
                pass

        return {
            "isAvailable": True,
            "isFallback": False,
            "engine": "PYTHON_DBSCAN",
            "model": "DBSCAN + Spherical Haversine Metric",
            "model_version": "3.2.0",
            "mode": mode,
            "department": department,
            "time_window": time_window,
            "eps_meters": eps_m,
            "configured_eps_meters": eps_m,
            "min_samples": min_pts,
            "configured_min_samples": min_pts,
            "total_valid_complaints": total_valid,
            "total_clusters": len(cluster_labels),
            "noise_count": noise_count,
            "noise_percentage": noise_pct,
            "total_citizen_reports_in_clusters": sum(h["total_report_count"] for h in hotspots),
            "hotspots": hotspots,
            "quality_metrics": quality_metrics,
            "generated_at": datetime.now(timezone.utc).isoformat()
        }
