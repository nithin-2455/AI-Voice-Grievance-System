/**
 * @file ComplaintGeographicHeatMap.jsx
 * @description Redesigned Village/Ward Complaint Distribution with Proportional Administrative Markers.
 * Renders Salem district administrative divisions and villages with proportional,
 * sequential color-coded area markers based on actual grievance volume.
 * Complaint pins are an optional micro-level layer (off by default).
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import { Card } from '../common/Card';
import { Button } from '../common/Button';
import { CATEGORIES, COMPLAINT_STATUS } from '../../models/schema.js';
import { getDistricts, getVillagesForDistrict, DISTRICT_MASTER_DATA } from '../../models/locationMaster.js';
import {
  MapPin,
  Compass,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Layers,
  Filter,
  Info,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  Shield,
  Eye,
  X,
  ChevronRight,
  Search,
  SlidersHorizontal,
  ExternalLink,
  FileText,
  Building2,
  Users,
  Maximize2,
  WifiOff,
  RefreshCw,
} from 'lucide-react';

import {
  DENSITY_TIERS,
  CHOROPLETH_TIERS,
  getDensityTier,
  getChoroplethTier,
  extractComplaintCoordinates,
  isValidCoordinate,
  calculateDistanceMeters,
  getComplaintVillage,
  getComplaintDistrict,
  filterComplaintsByMode,
  calculateGeographicExtent,
  aggregateComplaintsByVillage,
  aggregateDistrictVillagesWithMaster,
} from '../../services/analytics/geographicDensityService.js';

export {
  DENSITY_TIERS,
  CHOROPLETH_TIERS,
  getDensityTier,
  getChoroplethTier,
  extractComplaintCoordinates,
  isValidCoordinate,
  calculateDistanceMeters,
  getComplaintVillage,
  getComplaintDistrict,
  filterComplaintsByMode,
  calculateGeographicExtent,
  aggregateComplaintsByVillage,
  aggregateDistrictVillagesWithMaster,
};

/**
 * Escapes HTML characters for safe Leaflet popups
 */
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Main ComplaintGeographicHeatMap Component with Proportional Administrative Area Markers
 */
export const ComplaintGeographicHeatMap = ({
  complaints = [],
  currentUser = null,
  isDepartmentAdmin = false,
  isSuperAdmin = true,
  initialFilters = {},
  refreshKey = 0,
}) => {
  const navigate = useNavigate();

  // Mode Toggle: 'MASTER_ISSUES' (count each unique issue once) vs 'ALL_CITIZEN_REPORTS' (include duplicate citizen submissions)
  const [viewMode, setViewMode] = useState('MASTER_ISSUES');

  // Layer Toggles: Area markers are PRIMARY and always visible. Complaint pins & point density halos are optional and OFF by default.
  const [showComplaintPins, setShowComplaintPins] = useState(false);
  const [showDensityHalos, setShowDensityHalos] = useState(false);

  // Basemap Tile State
  const [isTilesLoading, setIsTilesLoading] = useState(true);
  const [tileError, setTileError] = useState(false);

  // Interactive Filters
  const [selectedDept, setSelectedDept] = useState(initialFilters.departmentId || 'all');
  const [selectedDistrict, setSelectedDistrict] = useState(initialFilters.district || 'all');
  const [selectedVillage, setSelectedVillage] = useState(initialFilters.village || 'all');
  const [selectedStatus, setSelectedStatus] = useState(initialFilters.status || 'all');
  const [selectedDateRange, setSelectedDateRange] = useState(initialFilters.dateRange || 'all_time');
  const [searchQuery, setSearchQuery] = useState('');

  // Inspection & Interaction State
  const [inspectedVillage, setInspectedVillage] = useState(null);
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [showExcludedModal, setShowExcludedModal] = useState(false);
  const [activeInspectorTab, setActiveInspectorTab] = useState('overview'); // 'overview' | 'grievances'

  // Map DOM and Instance References
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);
  const areaMarkersLayerGroupRef = useRef(null);
  const complaintPinsLayerGroupRef = useRef(null);
  const densityHalosLayerGroupRef = useRef(null);
  const highlightLayerGroupRef = useRef(null);

  // Sync with initialFilters if parent updates
  useEffect(() => {
    if (initialFilters.departmentId !== undefined) setSelectedDept(initialFilters.departmentId);
    if (initialFilters.district !== undefined) setSelectedDistrict(initialFilters.district);
    if (initialFilters.village !== undefined) setSelectedVillage(initialFilters.village);
    if (initialFilters.status !== undefined) setSelectedStatus(initialFilters.status);
    if (initialFilters.dateRange !== undefined) setSelectedDateRange(initialFilters.dateRange);
  }, [initialFilters.departmentId, initialFilters.district, initialFilters.village, initialFilters.status, initialFilters.dateRange, refreshKey]);

  // If department admin, enforce department filter
  useEffect(() => {
    if (isDepartmentAdmin && currentUser?.departmentId) {
      setSelectedDept(currentUser.departmentId);
    }
  }, [isDepartmentAdmin, currentUser?.departmentId]);

  const districts = getDistricts();
  const effectiveDistrict = selectedDistrict !== 'all' ? selectedDistrict : 'Salem';
  const availableVillages = getVillagesForDistrict(effectiveDistrict);

  // Step 1: Filter dataset by selected mode (Master Issues vs All Citizen Reports)
  const modeFilteredComplaints = useMemo(() => {
    return filterComplaintsByMode(complaints, viewMode);
  }, [complaints, viewMode]);

  // Step 2: Apply administrative filters (Date range, Department, District, Village, Status, Search)
  const fullyFilteredComplaints = useMemo(() => {
    const now = new Date();

    return modeFilteredComplaints.filter((c) => {
      if (!c) return false;

      // Department Filter
      if (selectedDept !== 'all') {
        const cDept = c.departmentId || c.department || c.categoryId;
        if (cDept !== selectedDept) return false;
      }

      // District Filter
      if (selectedDistrict !== 'all') {
        const cDist = getComplaintDistrict(c);
        if (cDist !== selectedDistrict) return false;
      }

      // Village Filter
      if (selectedVillage !== 'all') {
        const cVill = getComplaintVillage(c);
        if (cVill !== selectedVillage) return false;
      }

      // Status Filter
      if (selectedStatus !== 'all') {
        if (c.status !== selectedStatus) return false;
      }

      // Date Range Filter
      if (selectedDateRange !== 'all_time' && c.createdAt) {
        const cDate = new Date(c.createdAt);
        if (selectedDateRange === 'today') {
          const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          if (cDate < startOfToday) return false;
        } else if (selectedDateRange === 'last_7_days' || selectedDateRange === 'last_7d') {
          const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          if (cDate < sevenDaysAgo) return false;
        } else if (selectedDateRange === 'last_30_days' || selectedDateRange === 'last_30d') {
          const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          if (cDate < thirtyDaysAgo) return false;
        }
      }

      // Text Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const title = (c.title || '').toLowerCase();
        const id = (c.id || c.grievanceId || '').toLowerCase();
        const village = getComplaintVillage(c).toLowerCase();
        const landmark = (c.location?.landmark || c.landmark || '').toLowerCase();
        if (!title.includes(q) && !id.includes(q) && !village.includes(q) && !landmark.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [modeFilteredComplaints, selectedDept, selectedDistrict, selectedVillage, selectedStatus, selectedDateRange, searchQuery]);

  // Step 3: Partition into plotted (valid coordinates) and excluded records
  const { plottedComplaints, excludedComplaints } = useMemo(() => {
    const plotted = [];
    const excluded = [];

    fullyFilteredComplaints.forEach((c) => {
      const coords = extractComplaintCoordinates(c);
      if (coords) {
        plotted.push({
          ...c,
          coords,
          lat: coords.lat,
          lng: coords.lng,
          villageName: getComplaintVillage(c),
          districtName: getComplaintDistrict(c),
        });
      } else {
        excluded.push({
          ...c,
          villageName: getComplaintVillage(c),
          districtName: getComplaintDistrict(c),
          exclusionReason:
            c.lat == null && c.location?.lat == null
              ? 'Missing GPS coordinates in complaint record'
              : 'Coordinates out of valid geographic range or uninitialized null island',
        });
      }
    });

    return { plottedComplaints: plotted, excludedComplaints: excluded };
  }, [fullyFilteredComplaints]);

  // Step 4: Calculate local spatial density for individual complaint pins
  const densityEvaluatedComplaints = useMemo(() => {
    if (plottedComplaints.length === 0) return [];

    return plottedComplaints.map((c, i) => {
      let proximityCount = 1; // self

      plottedComplaints.forEach((other, j) => {
        if (i === j) return;
        const dist = calculateDistanceMeters(c.lat, c.lng, other.lat, other.lng);
        if (dist != null && dist <= 1200) {
          proximityCount += 1;
        }
      });

      return {
        ...c,
        localDensityCount: proximityCount,
        densityTier: getDensityTier(proximityCount),
      };
    });
  }, [plottedComplaints]);

  // Step 5: Village aggregations combining official Master Villages with actual complaints
  const villageSummaries = useMemo(() => {
    return aggregateDistrictVillagesWithMaster(effectiveDistrict, fullyFilteredComplaints);
  }, [effectiveDistrict, fullyFilteredComplaints]);

  // Step 6: Geographic bounding box of administrative markers
  const geoExtent = useMemo(() => {
    const validAreaPoints = villageSummaries
      .filter((v) => v.lat != null && v.lng != null)
      .map((v) => ({ lat: v.lat, lng: v.lng }));

    return calculateGeographicExtent(validAreaPoints.length > 0 ? validAreaPoints : densityEvaluatedComplaints);
  }, [villageSummaries, densityEvaluatedComplaints]);

  // -------------------------------------------------------------
  // Leaflet Map Initialization & Tile Setup
  // -------------------------------------------------------------
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      // Initialize map centered on Salem district headquarters
      const defaultCenter = [11.6643, 78.1460];
      const map = L.map(mapContainerRef.current, {
        center: defaultCenter,
        zoom: 11,
        zoomControl: false,
        attributionControl: false,
      });

      // Add OpenStreetMap Tile Layer
      const tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        crossOrigin: true,
      });

      tileLayer.on('loading', () => setIsTilesLoading(true));
      tileLayer.on('load', () => {
        setIsTilesLoading(false);
        setTileError(false);
      });
      tileLayer.on('tileerror', () => {
        setIsTilesLoading(false);
        setTileError(true);
      });

      tileLayer.addTo(map);
      tileLayerRef.current = tileLayer;

      // Create Layer Groups
      areaMarkersLayerGroupRef.current = L.layerGroup().addTo(map);
      densityHalosLayerGroupRef.current = L.layerGroup().addTo(map);
      complaintPinsLayerGroupRef.current = L.layerGroup().addTo(map);
      highlightLayerGroupRef.current = L.layerGroup().addTo(map);

      mapInstanceRef.current = map;
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // -------------------------------------------------------------
  // Render Proportional Village/Ward Area Markers & Optional Layers
  // -------------------------------------------------------------
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const areaGroup = areaMarkersLayerGroupRef.current;
    const halosGroup = densityHalosLayerGroupRef.current;
    const pinsGroup = complaintPinsLayerGroupRef.current;
    const highlightGroup = highlightLayerGroupRef.current;

    if (areaGroup) areaGroup.clearLayers();
    if (halosGroup) halosGroup.clearLayers();
    if (pinsGroup) pinsGroup.clearLayers();
    if (highlightGroup) highlightGroup.clearLayers();

    // 1. PRIMARY VISUALIZATION: Proportional Administrative Area Markers
    if (areaGroup) {
      villageSummaries.forEach((v) => {
        if (v.lat == null || v.lng == null) return; // Skip unmapped areas without coordinates

        const isSelected = inspectedVillage && v.name === inspectedVillage;
        const tier = v.choroplethTier;
        const radius = tier.radius || 16;
        const count = v.totalComplaints;

        // Custom DivIcon rendering proportional circle badge with complaint count
        const iconHtml = `
          <div style="
            position: relative;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            cursor: pointer;
          ">
            <div style="
              width: ${radius * 2}px;
              height: ${radius * 2}px;
              border-radius: 50%;
              background: ${tier.color};
              border: ${isSelected ? '3px solid #0f172a' : '2.5px solid #ffffff'};
              box-shadow: 0 3px 8px rgba(0, 0, 0, ${count > 0 ? '0.35' : '0.2'});
              display: flex;
              align-items: center;
              justify-content: center;
              color: #ffffff;
              font-weight: 800;
              font-size: ${radius > 20 ? '12px' : '10px'};
              transition: transform 0.15s ease, box-shadow 0.15s ease;
            ">
              ${count}
            </div>
            <div style="
              margin-top: 3px;
              background: rgba(15, 23, 42, 0.85);
              backdrop-filter: blur(4px);
              color: #ffffff;
              font-size: 10px;
              font-weight: 700;
              padding: 1px 6px;
              border-radius: 4px;
              white-space: nowrap;
              border: 1px solid rgba(255, 255, 255, 0.2);
              box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
            ">
              ${escapeHtml(v.name)}
            </div>
          </div>
        `;

        const customIcon = L.divIcon({
          html: iconHtml,
          className: 'nm-area-choropleth-marker',
          iconSize: [radius * 2, radius * 2 + 20],
          iconAnchor: [radius, radius],
        });

        const marker = L.marker([v.lat, v.lng], { icon: customIcon });

        // Rich Popup for Area Marker
        const popupContent = `
          <div style="font-family: inherit; min-width: 220px; max-width: 280px; padding: 2px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <span style="font-weight: 800; font-size: 13px; color: #0f172a;">${escapeHtml(v.name)}</span>
              <span style="font-size: 10px; font-weight: 700; background: ${tier.haloColor}; color: ${tier.color}; padding: 2px 6px; border-radius: 4px;">
                ${escapeHtml(tier.label)}
              </span>
            </div>
            <div style="font-size: 11px; color: #64748b; margin-bottom: 8px;">
              ${escapeHtml(v.zone)} • ${escapeHtml(v.district)} District
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 8px; margin-bottom: 8px;">
              <span style="font-size: 11px; color: #475569; font-weight: 600;">Complaints in Mode:</span>
              <span style="font-size: 14px; font-weight: 800; color: ${tier.color};">${count}</span>
            </div>
            <div style="font-size: 11px; color: #475569; display: flex; flex-direction: column; gap: 3px; margin-bottom: 8px;">
              <div><strong>Top Category:</strong> ${escapeHtml(v.topCategory)}</div>
              <div><strong>Headquarters GPS:</strong> ${v.lat.toFixed(4)}°N, ${v.lng.toFixed(4)}°E</div>
            </div>
            <button id="popup-area-btn-${escapeHtml(v.name)}" style="width: 100%; border: none; background: #1d4ed8; color: #ffffff; font-size: 11px; font-weight: 700; padding: 6px 10px; border-radius: 6px; cursor: pointer;">
              Inspect Area Breakdown &rarr;
            </button>
          </div>
        `;

        marker.bindPopup(popupContent, { offset: [0, -radius] });

        marker.on('popupopen', () => {
          const btn = document.getElementById(`popup-area-btn-${v.name}`);
          if (btn) {
            btn.onclick = () => {
              setInspectedVillage(v.name);
            };
          }
        });

        marker.on('click', () => {
          setInspectedVillage(v.name);
        });

        marker.addTo(areaGroup);
      });
    }

    // 2. OPTIONAL LAYER: Individual Complaint Pins (Micro-level investigation, off by default)
    if (showComplaintPins && pinsGroup) {
      densityEvaluatedComplaints.forEach((c) => {
        const isSelectedVillage = inspectedVillage && c.villageName === inspectedVillage;
        const tier = c.densityTier;

        const pinMarker = L.circleMarker([c.lat, c.lng], {
          radius: isSelectedVillage ? 7 : 5,
          fillColor: tier.color,
          color: isSelectedVillage ? '#0f172a' : '#ffffff',
          weight: isSelectedVillage ? 2 : 1.5,
          fillOpacity: 0.9,
        });

        const pinPopup = `
          <div style="font-family: inherit; min-width: 200px; padding: 2px;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 3px;">
              <span style="font-weight: 800; font-size: 11px; color: ${tier.color};">${escapeHtml(c.id || c.grievanceId)}</span>
              <span style="font-size: 9px; font-weight: 700; background: ${tier.haloColor}; color: ${tier.color}; padding: 1px 4px; border-radius: 3px;">${escapeHtml(c.status)}</span>
            </div>
            <div style="font-weight: 700; font-size: 12px; color: #0f172a; margin-bottom: 4px;">${escapeHtml(c.title)}</div>
            <div style="font-size: 10px; color: #64748b; margin-bottom: 6px;">${escapeHtml(c.villageName)} • ${escapeHtml(c.departmentName || c.departmentId)}</div>
            <a href="/officer/grievance/${encodeURIComponent(c.id || c.grievanceId)}" style="display: block; text-align: center; background: #2563eb; color: #ffffff; text-decoration: none; font-size: 10px; font-weight: 700; padding: 4px 8px; border-radius: 4px;">
              Open in Action Center &rarr;
            </a>
          </div>
        `;
        pinMarker.bindPopup(pinPopup, { offset: [0, -3] });
        pinMarker.addTo(pinsGroup);
      });
    }

    // 3. OPTIONAL LAYER: Local Point-Density Overlays (proximities around individual complaints, off by default)
    if (showDensityHalos && halosGroup) {
      densityEvaluatedComplaints.forEach((c) => {
        const tier = c.densityTier;
        const haloRadius = Math.max(280, Math.min(550, 250 + c.localDensityCount * 25));

        const halo = L.circle([c.lat, c.lng], {
          radius: haloRadius,
          color: tier.border,
          fillColor: tier.color,
          fillOpacity: 0.18,
          weight: 1,
          dashArray: '3, 3',
          interactive: false,
        });
        halo.addTo(halosGroup);
      });
    }

    // 4. Highlight Ring for Selected Village/Ward
    if (inspectedVillage && highlightGroup) {
      const selectedArea = villageSummaries.find((v) => v.name === inspectedVillage);
      if (selectedArea && selectedArea.lat != null && selectedArea.lng != null) {
        const highlightCircle = L.circle([selectedArea.lat, selectedArea.lng], {
          radius: 650,
          color: '#1d4ed8',
          fillColor: '#3b82f6',
          fillOpacity: 0.12,
          weight: 2.5,
          dashArray: '6, 6',
          interactive: false,
        });
        highlightCircle.addTo(highlightGroup);
      }
    }
  }, [villageSummaries, densityEvaluatedComplaints, inspectedVillage, showComplaintPins, showDensityHalos]);

  // -------------------------------------------------------------
  // Map Navigation Functions
  // -------------------------------------------------------------
  const handleZoomIn = () => {
    if (mapInstanceRef.current) mapInstanceRef.current.zoomIn();
  };

  const handleZoomOut = () => {
    if (mapInstanceRef.current) mapInstanceRef.current.zoomOut();
  };

  const handleResetView = () => {
    setInspectedVillage(null);
    setSelectedComplaint(null);
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView([geoExtent.centerLat, geoExtent.centerLng], 11);
    }
  };

  const handleFitData = () => {
    if (!mapInstanceRef.current) return;
    const pointsWithCoords = villageSummaries
      .filter((v) => v.lat != null && v.lng != null)
      .map((v) => [v.lat, v.lng]);

    if (pointsWithCoords.length > 0) {
      const bounds = L.latLngBounds(pointsWithCoords);
      mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
    }
  };

  const handleRetryTiles = () => {
    if (tileLayerRef.current) {
      setTileError(false);
      setIsTilesLoading(true);
      tileLayerRef.current.redraw();
    }
  };

  // Synchronized village selection: centers map on verified administrative coordinates
  const handleSelectVillage = (villageName) => {
    setInspectedVillage(villageName);

    if (!mapInstanceRef.current) return;
    const target = villageSummaries.find((v) => v.name === villageName);
    if (target && target.lat != null && target.lng != null) {
      mapInstanceRef.current.flyTo([target.lat, target.lng], 13, { duration: 0.8 });
    }
  };

  // Inspect active village details
  const activeVillageData = useMemo(() => {
    if (!inspectedVillage) return null;
    return villageSummaries.find((v) => v.name === inspectedVillage) || null;
  }, [inspectedVillage, villageSummaries]);

  // Counts for transparency strip
  const totalEvaluated = fullyFilteredComplaints.length;
  const plottedCount = plottedComplaints.length;
  const excludedCount = excludedComplaints.length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* 1. Header Banner & Mode Selector */}
      <Card style={{ padding: '1.25rem 1.5rem', background: 'var(--slate-50, #f8fafc)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.25rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: 'var(--primary-700, #1d4ed8)',
                  color: '#ffffff',
                }}
              >
                <Building2 size={18} />
              </div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'var(--navy-deep, #0f172a)' }}>
                Village/Ward Complaint Distribution — Proportional Markers
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--slate-600, #475569)' }}>
              Administrative volume overview across {effectiveDistrict} district municipal divisions, wards, and villages.
            </p>
          </div>

          {/* Mode Selector Toggle: Master Issues vs All Citizen Reports */}
          <div
            style={{
              display: 'inline-flex',
              padding: '0.25rem',
              borderRadius: '8px',
              background: 'var(--slate-200, #e2e8f0)',
              gap: '0.25rem',
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode('MASTER_ISSUES')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.8rem',
                fontWeight: viewMode === 'MASTER_ISSUES' ? 700 : 500,
                color: viewMode === 'MASTER_ISSUES' ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-600, #475569)',
                background: viewMode === 'MASTER_ISSUES' ? '#ffffff' : 'transparent',
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                boxShadow: viewMode === 'MASTER_ISSUES' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s ease',
              }}
              title="Counts each master issue once. Duplicate citizen reports are grouped under the master issue."
            >
              <Shield size={14} />
              Master Issues Mode (Unique)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('ALL_CITIZEN_REPORTS')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.8rem',
                fontWeight: viewMode === 'ALL_CITIZEN_REPORTS' ? 700 : 500,
                color: viewMode === 'ALL_CITIZEN_REPORTS' ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-600, #475569)',
                background: viewMode === 'ALL_CITIZEN_REPORTS' ? '#ffffff' : 'transparent',
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                boxShadow: viewMode === 'ALL_CITIZEN_REPORTS' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s ease',
              }}
              title="Counts every individual citizen report submitted, including duplicate reports."
            >
              <Users size={14} />
              All Citizen Reports Mode
            </button>
          </div>
        </div>

        {/* Boundary Integrity & Methodology Notice */}
        <div
          style={{
            marginTop: '0.85rem',
            padding: '0.6rem 0.85rem',
            background: '#ffffff',
            borderRadius: '6px',
            border: '1px solid var(--slate-200, #e2e8f0)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            fontSize: '0.775rem',
            color: 'var(--slate-600, #475569)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <MapPin size={14} style={{ color: 'var(--primary-600, #2563eb)' }} />
            <span>
              <strong>Administrative Jurisdiction:</strong> {effectiveDistrict} District • <strong>Villages Tracked:</strong> {villageSummaries.length}
            </span>
            <span style={{ color: 'var(--slate-400)' }}>•</span>
            <span>
              <strong>Headquarters Center:</strong> ({geoExtent.centerLat.toFixed(4)}°, {geoExtent.centerLng.toFixed(4)}°)
            </span>
          </div>
          <div style={{ color: 'var(--slate-500)', fontSize: '0.725rem' }}>
            Proportional Area Markers at verified headquarters • OpenStreetMap Basemap Layer
          </div>
        </div>

        {/* Data Exclusion Transparency Strip */}
        <div
          style={{
            marginTop: '0.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            fontSize: '0.775rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--slate-700, #334155)' }}>
              <strong>Evaluated in Mode:</strong> {totalEvaluated}
            </span>
            <span style={{ color: '#059669' }}>
              <strong>Mapped in Villages:</strong> {fullyFilteredComplaints.length - excludedCount}
            </span>
            <span style={{ color: excludedCount > 0 ? '#d97706' : 'var(--slate-500)' }}>
              <strong>Unmapped / Needs Location:</strong> {excludedCount}
            </span>
          </div>

          {excludedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowExcludedModal(true)}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--primary-700, #1d4ed8)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '0.75rem',
                textDecoration: 'underline',
                padding: 0,
              }}
            >
              View {excludedCount} Unmapped / Excluded Record{excludedCount > 1 ? 's' : ''}
            </button>
          )}
        </div>
      </Card>

      {/* 2. Map-Specific Administrative Filters Bar */}
      <Card style={{ padding: '0.85rem 1.25rem' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '0.75rem',
            alignItems: 'center',
          }}
        >
          {/* Department Filter */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.725rem', marginBottom: '0.2rem' }}>
              Department
            </label>
            {isSuperAdmin ? (
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="form-select"
                style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
              >
                <option value="all">All Departments</option>
                {Object.values(CATEGORIES).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.departmentName}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                disabled
                value={
                  Object.values(CATEGORIES).find((c) => c.id === currentUser?.departmentId)?.departmentName ||
                  currentUser?.departmentId?.toUpperCase()
                }
                className="form-input"
                style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem', background: 'var(--slate-100)' }}
              />
            )}
          </div>

          {/* District Filter */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.725rem', marginBottom: '0.2rem' }}>
              District
            </label>
            <select
              value={selectedDistrict}
              onChange={(e) => {
                setSelectedDistrict(e.target.value);
                setSelectedVillage('all');
              }}
              className="form-select"
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
            >
              <option value="all">Salem (Primary District)</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Village Filter */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.725rem', marginBottom: '0.2rem' }}>
              Village / Ward
            </label>
            <select
              value={selectedVillage}
              onChange={(e) => {
                setSelectedVillage(e.target.value);
                if (e.target.value !== 'all') {
                  handleSelectVillage(e.target.value);
                }
              }}
              className="form-select"
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
            >
              <option value="all">All Villages & Wards ({availableVillages.length})</option>
              {availableVillages.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {/* Grievance Status Filter */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.725rem', marginBottom: '0.2rem' }}>
              Status
            </label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
            >
              <option value="all">All Statuses</option>
              <option value={COMPLAINT_STATUS.SUBMITTED}>Submitted</option>
              <option value={COMPLAINT_STATUS.SEEN}>Seen / Acknowledged</option>
              <option value={COMPLAINT_STATUS.IN_PROGRESS}>In Progress</option>
              <option value={COMPLAINT_STATUS.VERIFICATION}>Under Verification</option>
              <option value={COMPLAINT_STATUS.VERIFIED_RESOLVED}>Verified Resolved</option>
              <option value={COMPLAINT_STATUS.CLOSED}>Closed</option>
            </select>
          </div>

          {/* Date Range */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.725rem', marginBottom: '0.2rem' }}>
              Time Period
            </label>
            <select
              value={selectedDateRange}
              onChange={(e) => setSelectedDateRange(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
            >
              <option value="all_time">All Time</option>
              <option value="today">Today</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="last_30_days">Last 30 Days</option>
            </select>
          </div>

          {/* Quick Search */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.725rem', marginBottom: '0.2rem' }}>
              Search Map
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                placeholder="Village, Title, ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="form-input"
                style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem 0.35rem 1.8rem' }}
              />
              <Search
                size={12}
                style={{
                  position: 'absolute',
                  left: '0.6rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--slate-400)',
                }}
              />
            </div>
          </div>
        </div>
      </Card>

      {/* 3. Main Split View: Proportional Choropleth Map (Left/Center) + Area Breakdown (Right) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.85fr) minmax(320px, 1.15fr)',
          gap: '1.25rem',
          alignItems: 'start',
        }}
      >
        {/* LEFT / CENTER: Interactive Leaflet Map Container */}
        <Card style={{ padding: '1rem', position: 'relative', overflow: 'hidden' }}>
          {/* Map Header & Controls Strip */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.75rem',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--navy-deep, #0f172a)' }}>
                Village/Ward Area Map
              </span>

              {/* Optional Layer Toggles */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginLeft: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setShowComplaintPins(!showComplaintPins)}
                  style={{
                    padding: '0.2rem 0.55rem',
                    fontSize: '0.725rem',
                    fontWeight: 600,
                    borderRadius: '4px',
                    border: '1px solid var(--slate-300)',
                    background: showComplaintPins ? 'var(--primary-50, #eff6ff)' : '#ffffff',
                    color: showComplaintPins ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-500)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                  title="Toggle individual complaint pins (Micro-level investigation, off by default)"
                >
                  <MapPin size={12} />
                  Complaint Pins {showComplaintPins ? '(ON)' : '(OFF)'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDensityHalos(!showDensityHalos)}
                  style={{
                    padding: '0.2rem 0.55rem',
                    fontSize: '0.725rem',
                    fontWeight: 600,
                    borderRadius: '4px',
                    border: '1px solid var(--slate-300)',
                    background: showDensityHalos ? 'var(--primary-50, #eff6ff)' : '#ffffff',
                    color: showDensityHalos ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-500)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                  title="Toggle local point-density halos (proximity overlays, off by default)"
                >
                  <Flame size={12} />
                  Density Overlays {showDensityHalos ? '(ON)' : '(OFF)'}
                </button>
              </div>
            </div>

            {/* Map Action Buttons */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Button
                variant="secondary"
                size="sm"
                icon={Maximize2}
                onClick={handleFitData}
                title="Fit to All Area Markers"
                style={{ padding: '0.35rem 0.55rem' }}
              >
                Fit Data
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={ZoomIn}
                onClick={handleZoomIn}
                title="Zoom In"
                style={{ padding: '0.35rem 0.55rem' }}
              />
              <Button
                variant="secondary"
                size="sm"
                icon={ZoomOut}
                onClick={handleZoomOut}
                title="Zoom Out"
                style={{ padding: '0.35rem 0.55rem' }}
              />
              <Button
                variant="secondary"
                size="sm"
                icon={RotateCcw}
                onClick={handleResetView}
                title="Reset View to Jurisdiction Center"
                style={{ padding: '0.35rem 0.55rem' }}
              >
                Reset
              </Button>
            </div>
          </div>

          {/* Real Leaflet Map Viewport */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '560px',
              borderRadius: '8px',
              overflow: 'hidden',
              border: '1px solid var(--slate-300, #cbd5e1)',
              background: '#f1f5f9',
            }}
          >
            {/* The Actual Leaflet Map Div */}
            <div
              ref={mapContainerRef}
              style={{
                width: '100%',
                height: '100%',
                zIndex: 1,
              }}
            />

            {/* Tile Loading Indicator */}
            {isTilesLoading && (
              <div
                style={{
                  position: 'absolute',
                  top: '0.75rem',
                  left: '0.75rem',
                  background: 'rgba(15, 23, 42, 0.85)',
                  backdropFilter: 'blur(4px)',
                  color: '#ffffff',
                  padding: '0.35rem 0.65rem',
                  borderRadius: '6px',
                  fontSize: '0.725rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  zIndex: 1000,
                  pointerEvents: 'none',
                }}
              >
                <div
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    border: '2px solid #ffffff',
                    borderTopColor: 'transparent',
                    animation: 'spin 1s linear infinite',
                  }}
                />
                Loading OpenStreetMap tiles...
              </div>
            )}

            {/* Tile Error / Network Offline Banner */}
            {tileError && (
              <div
                style={{
                  position: 'absolute',
                  top: '0.75rem',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  background: 'rgba(239, 68, 68, 0.95)',
                  backdropFilter: 'blur(6px)',
                  color: '#ffffff',
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                  zIndex: 1000,
                  boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                }}
              >
                <WifiOff size={16} />
                <span>OpenStreetMap tiles are currently unreachable. Administrative area markers remain 100% active.</span>
                <button
                  type="button"
                  onClick={handleRetryTiles}
                  style={{
                    background: '#ffffff',
                    color: '#dc2626',
                    border: 'none',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    fontSize: '0.7rem',
                  }}
                >
                  Retry
                </button>
              </div>
            )}

            {/* 5-Tier Sequential Choropleth Legend (Floating in Bottom-Left) */}
            <div
              style={{
                position: 'absolute',
                bottom: '1.75rem',
                left: '0.75rem',
                background: 'rgba(255, 255, 255, 0.95)',
                backdropFilter: 'blur(6px)',
                padding: '0.65rem 0.85rem',
                borderRadius: '8px',
                border: '1px solid var(--slate-300)',
                color: '#0f172a',
                zIndex: 1000,
                fontSize: '0.725rem',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.12)',
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: '0.35rem', color: '#1e293b' }}>
                Area Complaint Volume Scale
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: CHOROPLETH_TIERS.ZERO.color }} />
                  <span style={{ color: '#475569' }}>0 complaints (Zero Volume)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ width: '12px', height: '12px', borderRadius: '50%', background: CHOROPLETH_TIERS.LOW.color }} />
                  <span style={{ color: '#334155' }}>1–2 complaints (Low Volume)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ width: '14px', height: '14px', borderRadius: '50%', background: CHOROPLETH_TIERS.MODERATE.color }} />
                  <span style={{ color: '#334155' }}>3–5 complaints (Moderate Volume)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ width: '16px', height: '16px', borderRadius: '50%', background: CHOROPLETH_TIERS.HIGH.color }} />
                  <span style={{ color: '#334155' }}>6–10 complaints (High Volume)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ width: '18px', height: '18px', borderRadius: '50%', background: CHOROPLETH_TIERS.VERY_HIGH.color }} />
                  <span style={{ color: '#334155', fontWeight: 600 }}>&gt;10 complaints (Critical Volume)</span>
                </div>
              </div>
            </div>

            {/* Official OpenStreetMap Attribution Bar */}
            <div
              style={{
                position: 'absolute',
                bottom: 0,
                right: 0,
                background: 'rgba(255, 255, 255, 0.85)',
                padding: '2px 8px',
                fontSize: '10px',
                color: '#475569',
                zIndex: 1000,
                borderTopLeftRadius: '4px',
              }}
            >
              &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', textDecoration: 'none' }}>OpenStreetMap</a> contributors
            </div>
          </div>
        </Card>

        {/* RIGHT COLUMN: Village / Area Breakdown & Inspection Drawer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {activeVillageData ? (
            /* Selected Village Detailed Inspection Drawer */
            <Card style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <Building2 size={16} style={{ color: activeVillageData.choroplethTier.color }} />
                    <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: 'var(--navy-deep, #0f172a)' }}>
                      {activeVillageData.name}
                    </h3>
                    {activeVillageData.isUnmapped && (
                      <span
                        style={{
                          fontSize: '0.65rem',
                          background: '#fef3c7',
                          color: '#b45309',
                          padding: '0.15rem 0.4rem',
                          borderRadius: '4px',
                          fontWeight: 700,
                        }}
                      >
                        ⚠️ Unmapped / Needs Boundary
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.15rem' }}>
                    {activeVillageData.zone} • {activeVillageData.district} District
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setInspectedVillage(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '0.25rem',
                    cursor: 'pointer',
                    color: 'var(--slate-400)',
                  }}
                  title="Close Area Inspector"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Warning Notice for Unmapped Areas */}
              {activeVillageData.isUnmapped && (
                <div
                  style={{
                    padding: '0.75rem',
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: '6px',
                    marginBottom: '0.85rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#92400e', fontWeight: 700, fontSize: '0.75rem', marginBottom: '0.2rem' }}>
                    <AlertTriangle size={14} />
                    Unmapped Area Notice
                  </div>
                  <p style={{ margin: 0, fontSize: '0.725rem', color: '#78350f', lineHeight: 1.35 }}>
                    This area has recorded complaints but lacks verified administrative boundary or headquarters GPS coordinates in the master data. Please verify on-site coordinates during Action Center processing.
                  </p>
                </div>
              )}

              {/* Area KPI Row */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '0.65rem',
                  marginBottom: '1rem',
                }}
              >
                <div
                  style={{
                    padding: '0.65rem 0.75rem',
                    borderRadius: '6px',
                    background: 'var(--slate-50)',
                    border: '1px solid var(--slate-200)',
                  }}
                >
                  <div style={{ fontSize: '0.7rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>
                    Complaints Recorded
                  </div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--navy-deep)' }}>
                    {activeVillageData.totalComplaints}
                  </div>
                </div>

                <div
                  style={{
                    padding: '0.65rem 0.75rem',
                    borderRadius: '6px',
                    background: 'var(--slate-50)',
                    border: '1px solid var(--slate-200)',
                  }}
                >
                  <div style={{ fontSize: '0.7rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>
                    Volume Tier
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.2rem' }}>
                    <span
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        background: activeVillageData.choroplethTier.color,
                      }}
                    />
                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: activeVillageData.choroplethTier.color }}>
                      {activeVillageData.choroplethTier.label}
                    </span>
                  </div>
                </div>
              </div>

              {/* Tabs for Area Drawer: Overview vs Grievances List */}
              <div
                style={{
                  display: 'flex',
                  gap: '0.5rem',
                  marginBottom: '0.85rem',
                  borderBottom: '1px solid var(--slate-200)',
                  paddingBottom: '0.35rem',
                }}
              >
                <button
                  type="button"
                  onClick={() => setActiveInspectorTab('overview')}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '0.35rem 0.65rem',
                    fontSize: '0.8rem',
                    fontWeight: activeInspectorTab === 'overview' ? 700 : 500,
                    color: activeInspectorTab === 'overview' ? 'var(--primary-700)' : 'var(--slate-500)',
                    borderBottom: activeInspectorTab === 'overview' ? '2px solid var(--primary-700)' : '2px solid transparent',
                    cursor: 'pointer',
                  }}
                >
                  Category & Status
                </button>
                <button
                  type="button"
                  onClick={() => setActiveInspectorTab('grievances')}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '0.35rem 0.65rem',
                    fontSize: '0.8rem',
                    fontWeight: activeInspectorTab === 'grievances' ? 700 : 500,
                    color: activeInspectorTab === 'grievances' ? 'var(--primary-700)' : 'var(--slate-500)',
                    borderBottom: activeInspectorTab === 'grievances' ? '2px solid var(--primary-700)' : '2px solid transparent',
                    cursor: 'pointer',
                  }}
                >
                  Grievances ({activeVillageData.complaints.length})
                </button>
              </div>

              {activeInspectorTab === 'overview' ? (
                <div>
                  {activeVillageData.totalComplaints === 0 ? (
                    <div style={{ textAlign: 'center', padding: '1.5rem 0.5rem', color: 'var(--slate-500)', fontSize: '0.85rem' }}>
                      No active grievances recorded in this village under the selected filter criteria.
                    </div>
                  ) : (
                    <>
                      {/* Department Breakdown Bars */}
                      <div style={{ marginBottom: '1rem' }}>
                        <div style={{ fontSize: '0.775rem', fontWeight: 700, color: 'var(--slate-700)', marginBottom: '0.5rem' }}>
                          Department Breakdown
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                          {Object.entries(activeVillageData.categoryCounts).map(([catId, count]) => {
                            const catDef = Object.values(CATEGORIES).find((c) => c.id === catId);
                            const label = catDef ? catDef.departmentName : catId.toUpperCase();
                            const pct = Math.round((count / activeVillageData.totalComplaints) * 100);

                            return (
                              <div key={catId}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '0.15rem' }}>
                                  <span>{label}</span>
                                  <span style={{ fontWeight: 600, color: 'var(--slate-600)' }}>
                                    {count} ({pct}%)
                                  </span>
                                </div>
                                <div style={{ height: '6px', background: 'var(--slate-100)', borderRadius: '3px', overflow: 'hidden' }}>
                                  <div
                                    style={{
                                      width: `${pct}%`,
                                      height: '100%',
                                      background: 'var(--primary-600, #2563eb)',
                                      borderRadius: '3px',
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Status Breakdown Pills */}
                      <div>
                        <div style={{ fontSize: '0.775rem', fontWeight: 700, color: 'var(--slate-700)', marginBottom: '0.5rem' }}>
                          Status Distribution
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                          {Object.entries(activeVillageData.statusCounts).map(([status, count]) => (
                            <div
                              key={status}
                              style={{
                                padding: '0.25rem 0.55rem',
                                borderRadius: '4px',
                                background: 'var(--slate-100)',
                                fontSize: '0.725rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                              }}
                            >
                              <span style={{ fontWeight: 700, color: 'var(--slate-800)' }}>{count}</span>
                              <span style={{ color: 'var(--slate-600)' }}>{status}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                /* Grievances List in Selected Village */
                <div style={{ maxHeight: '380px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {activeVillageData.complaints.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '1.5rem 0.5rem', color: 'var(--slate-500)', fontSize: '0.85rem' }}>
                      No grievance records available.
                    </div>
                  ) : (
                    activeVillageData.complaints.map((c) => (
                      <div
                        key={c.id || c.grievanceId}
                        style={{
                          padding: '0.65rem 0.75rem',
                          borderRadius: '6px',
                          background: 'var(--slate-50)',
                          border: '1px solid var(--slate-200)',
                          fontSize: '0.775rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                          <span style={{ fontWeight: 800, color: 'var(--primary-700)' }}>
                            {c.id || c.grievanceId}
                          </span>
                          <span
                            style={{
                              fontSize: '0.65rem',
                              padding: '0.1rem 0.4rem',
                              borderRadius: '4px',
                              background: 'var(--slate-200)',
                              color: 'var(--slate-700)',
                              fontWeight: 600,
                            }}
                          >
                            {c.status}
                          </span>
                        </div>
                        <div style={{ fontWeight: 600, color: 'var(--slate-800)', marginBottom: '0.25rem', lineHeight: 1.25 }}>
                          {c.title}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.35rem' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--slate-500)' }}>
                            Priority: {c.priorityLevel || c.severity || 'Normal'}
                          </span>
                          <Link
                            to={`/officer/grievance/${encodeURIComponent(c.id || c.grievanceId)}`}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.2rem',
                              color: 'var(--primary-600)',
                              textDecoration: 'none',
                              fontWeight: 600,
                              fontSize: '0.725rem',
                            }}
                          >
                            Action Center <ExternalLink size={10} />
                          </Link>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              <div style={{ marginTop: '1rem', textAlign: 'center' }}>
                <Button variant="secondary" size="sm" onClick={() => setInspectedVillage(null)} style={{ width: '100%' }}>
                  Back to All Areas
                </Button>
              </div>
            </Card>
          ) : (
            /* Ranked Village & Area Summary List */
            <Card style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
                <div>
                  <h3 style={{ fontSize: '1rem', fontWeight: 800, margin: 0, color: 'var(--navy-deep, #0f172a)' }}>
                    Villages & Wards Ranked
                  </h3>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)' }}>
                    {villageSummaries.length} administrative areas in {effectiveDistrict}
                  </div>
                </div>
              </div>

              {villageSummaries.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--slate-500)', fontSize: '0.85rem' }}>
                  No geographic locations match the filter criteria.
                </div>
              ) : (
                <div style={{ maxHeight: '460px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {villageSummaries.map((v, idx) => {
                    const isUnmapped = v.isUnmapped || !v.hasGeometry;

                    return (
                      <div
                        key={v.name}
                        onClick={() => handleSelectVillage(v.name)}
                        style={{
                          padding: '0.65rem 0.85rem',
                          borderRadius: '6px',
                          background: isUnmapped ? '#fffbeb' : 'var(--slate-50)',
                          border: isUnmapped ? '1px solid #fde68a' : '1px solid var(--slate-200)',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          transition: 'all 0.15s ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = isUnmapped ? '#fef3c7' : '#ffffff';
                          e.currentTarget.style.borderColor = 'var(--primary-400, #60a5fa)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = isUnmapped ? '#fffbeb' : 'var(--slate-50)';
                          e.currentTarget.style.borderColor = isUnmapped ? '#fde68a' : 'var(--slate-200)';
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <span
                            style={{
                              width: '20px',
                              height: '20px',
                              borderRadius: '50%',
                              background: v.choroplethTier.color,
                              color: '#ffffff',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            {idx + 1}
                          </span>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.85rem', color: isUnmapped ? '#92400e' : 'var(--slate-800)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                              {v.name}
                              {isUnmapped && (
                                <span style={{ fontSize: '0.65rem', background: '#fef3c7', color: '#b45309', padding: '0.1rem 0.35rem', borderRadius: '4px' }}>
                                  Unmapped
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--slate-500)' }}>
                              {v.zone} • Top: {v.topCategory}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span
                            style={{
                              fontSize: '0.75rem',
                              fontWeight: 800,
                              padding: '0.15rem 0.5rem',
                              borderRadius: '4px',
                              background: v.choroplethTier.haloColor,
                              color: v.choroplethTier.color,
                            }}
                          >
                            {v.totalComplaints}
                          </span>
                          <ChevronRight size={14} style={{ color: 'var(--slate-400)' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}
        </div>
      </div>

      {/* 4. Excluded Records Transparency Modal */}
      {showExcludedModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '12px',
              maxWidth: '620px',
              width: '100%',
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid var(--slate-200)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertTriangle size={20} style={{ color: '#d97706' }} />
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                  Unmapped Records / Needs Location Correction ({excludedComplaints.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowExcludedModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--slate-400)' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '1rem 1.5rem', overflowY: 'auto' }}>
              <div
                style={{
                  background: '#fef3c7',
                  border: '1px solid #fde68a',
                  borderRadius: '6px',
                  padding: '0.75rem',
                  marginBottom: '1rem',
                  fontSize: '0.8rem',
                  color: '#92400e',
                }}
              >
                <strong>Location Correction Notice:</strong> These records were excluded from spatial map plotting because they lack valid latitude and longitude coordinates. Field officers verify location during on-site investigation in the Action Center.
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {excludedComplaints.map((c) => (
                  <div
                    key={c.id || c.grievanceId}
                    style={{
                      padding: '0.65rem 0.85rem',
                      borderRadius: '6px',
                      background: 'var(--slate-50)',
                      border: '1px solid var(--slate-200)',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                      <span style={{ fontWeight: 700, color: 'var(--navy-deep)' }}>
                        {c.id || c.grievanceId}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: '#d97706', fontWeight: 600 }}>
                        {c.exclusionReason}
                      </span>
                    </div>
                    <div style={{ color: 'var(--slate-700)', marginBottom: '0.25rem' }}>{c.title}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.35rem' }}>
                      <span style={{ fontSize: '0.725rem', color: 'var(--slate-500)' }}>
                        Area: {c.villageName} • Dept: {c.departmentId || c.categoryId} • Status: {c.status}
                      </span>
                      <Link
                        to={`/officer/grievance/${encodeURIComponent(c.id || c.grievanceId)}`}
                        style={{
                          fontSize: '0.725rem',
                          color: 'var(--primary-700)',
                          fontWeight: 700,
                          textDecoration: 'none',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.2rem',
                        }}
                      >
                        Action Center <ExternalLink size={10} />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div
              style={{
                padding: '1rem 1.5rem',
                borderTop: '1px solid var(--slate-200)',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <Button variant="primary" size="sm" onClick={() => setShowExcludedModal(false)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ComplaintGeographicHeatMap;
