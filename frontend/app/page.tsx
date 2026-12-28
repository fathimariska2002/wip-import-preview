
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import BackendStatus from "./components/BackendStatus";

// =====================================================
// TYPES
// =====================================================

type AdminProfile = {
  id: number;
  full_name: string;
  email: string;
  role: string;
  is_active?: boolean;
  created_at?: string;
};

type ValidRow = {
  rowNumber: number;
  batchId: string;
  productionOrder: string;
  batchWeightKg: number;
};

type RowError = {
  rowNumber: number;
  column: string;
  message: string;
};

type AutoCorrection = {
  id: string;
  rowNumber: number;
  column: string;
  originalValue: string;
  suggestedValue: string;
  message: string;
};

type PreviewResult = {
  summary: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
  };
  validRows: ValidRow[];
  rowErrors: RowError[];
  autoCorrections: AutoCorrection[];
};

type IssueFilter = "all" | "auto" | "attention";

type DisplayIssue = {
  key: string;
  rowNumber: number;
  column: string;
  message: string;
  kind: "auto" | "attention";
  correctionId?: string;
  originalValue?: string;
  suggestedValue?: string;
};

type SortColumn =
  | "batchId"
  | "productionOrder"
  | "batchWeightKg";

type ValidationHistoryItem = {
  id: number;
  fileName: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  successRate: number;
  status: string;
  createdAt: string;
};

type ValidationHistoryDetails = ValidationHistoryItem & {
  errors: {
    id: number;
    rowNumber: number;
    column: string;
    message: string;
    originalValue: string | null;
    suggestedCorrection: string | null;
  }[];
};

type ActivityItem = {
  id: number;
  action: string;
  description: string;
  createdAt: string;
};

// =====================================================
// API CONFIGURATION
// =====================================================

const API_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://127.0.0.1:8000";

// =====================================================
// MAIN COMPONENT
// =====================================================

export default function WipImportPreviewPage() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  // ---------------------------------------------------
  // ADMIN PROFILE
  // ---------------------------------------------------

  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);

  // ---------------------------------------------------
  // WORKBOOK STATES
  // ---------------------------------------------------

  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<PreviewResult | null>(null);

  const [loading, setLoading] = useState(false);
  const [correctionLoading, setCorrectionLoading] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);

  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [isDragging, setIsDragging] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);

  // ---------------------------------------------------
  // ISSUE MANAGEMENT
  // ---------------------------------------------------

  const [selectedIssues, setSelectedIssues] = useState<string[]>([]);
  const [issueFilter, setIssueFilter] = useState<IssueFilter>("all");

  const [recordSearch, setRecordSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortColumn>("batchId");
  const [sortDirection, setSortDirection] =
    useState<"asc" | "desc">("asc");

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [issueSearch, setIssueSearch] = useState("");

  // ---------------------------------------------------
  // DATABASE STATES
  // ---------------------------------------------------

  const [validationHistory, setValidationHistory] =
    useState<ValidationHistoryItem[]>([]);

  const [activities, setActivities] = useState<ActivityItem[]>([]);

  const [historyLoading, setHistoryLoading] = useState(false);
  const [activityLoading, setActivityLoading] = useState(false);

  const [selectedHistory, setSelectedHistory] =
    useState<ValidationHistoryDetails | null>(null);

  const [historyDetailsLoading, setHistoryDetailsLoading] =
    useState(false);

  const [historyError, setHistoryError] = useState("");

  // =====================================================
  // DATABASE API
  // =====================================================

  async function fetchValidationHistory() {
    setHistoryLoading(true);
    setHistoryError("");

    try {
      const response = await fetch(
        `${API_URL}/api/wip-import/history`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      if (!response.ok) {
        throw new Error("Unable to load validation history.");
      }

      const data = await response.json();

      setValidationHistory(data.history ?? []);
    } catch (err) {
      setHistoryError(
        err instanceof Error
          ? err.message
          : "Unable to load validation history."
      );
    } finally {
      setHistoryLoading(false);
    }
  }

  async function fetchActivities() {
    setActivityLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/api/wip-import/activity`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      if (!response.ok) {
        throw new Error("Unable to load activity.");
      }

      const data = await response.json();

      setActivities(data.activities ?? []);
    } catch (err) {
      console.error("Activity loading failed:", err);
    } finally {
      setActivityLoading(false);
    }
  }

  async function fetchHistoryDetails(id: number) {
    setHistoryDetailsLoading(true);
    setSelectedHistory(null);
    setError("");

    try {
      const response = await fetch(
        `${API_URL}/api/wip-import/history/${id}`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      if (!response.ok) {
        throw new Error("Unable to load validation details.");
      }

      const data: ValidationHistoryDetails =
        await response.json();

      setSelectedHistory(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load validation details."
      );
    } finally {
      setHistoryDetailsLoading(false);
    }
  }

  async function refreshDatabaseData() {
    await Promise.all([
      fetchValidationHistory(),
      fetchActivities(),
    ]);
  }

  // =====================================================
  // INITIAL AUTHENTICATION CHECK
  // =====================================================

  useEffect(() => {
    let cancelled = false;

    async function initializeDashboard() {
      setProfileLoading(true);

      try {
        const response = await fetch("/api/auth/me", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        if (cancelled) return;

        if (response.status === 401) {
          setAdmin(null);
          router.replace("/login");
          return;
        }

        if (!response.ok) {
          throw new Error(
            "Unable to verify administrator session."
          );
        }

        const data = await response.json();

        // The backend response is:
        // { "user": { "id": 1, "full_name": "...", ... } }

        if (!data?.user) {
          throw new Error(
            "Administrator information was not returned."
          );
        }

        if (cancelled) return;

        setAdmin(data.user);

        // Load database information only after
        // the administrator has been authenticated.

        await refreshDatabaseData();
      } catch (err) {
        console.error(
          "Dashboard initialization failed:",
          err
        );

        if (!cancelled) {
          setAdmin(null);
          router.replace("/login");
        }
      } finally {
        if (!cancelled) {
          setProfileLoading(false);
        }
      }
    }

    initializeDashboard();

    return () => {
      cancelled = true;
    };
  }, [router]);

  // =====================================================
  // LOGOUT
  // =====================================================

  async function handleLogout() {
    if (logoutLoading) return;

    setLogoutLoading(true);
    setError("");

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Unable to log out.");
      }

      setAdmin(null);
      setProfileMenuOpen(false);

      router.replace("/login");
      router.refresh();
    } catch (err) {
      console.error("Logout failed:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to log out. Please try again."
      );
    } finally {
      setLogoutLoading(false);
    }
  }

  const adminInitials = admin?.full_name
    ? admin.full_name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase()
    : "A";

  // =====================================================
  // HELPERS
  // =====================================================

  function formatDate(date: string) {
    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return date;

    return parsedDate.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function formatFileSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;

    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  // =====================================================
  // FILE SELECTION
  // =====================================================

  function selectFile(nextFile?: File) {
    if (!nextFile) return;

    if (!nextFile.name.toLowerCase().endsWith(".xlsx")) {
      setFile(null);
      setResult(null);
      setSelectedIssues([]);

      setError(
        "Please choose an Excel workbook with the .xlsx extension."
      );

      setSuccessMessage("");
      return;
    }

    setFile(nextFile);
    setResult(null);
    setSelectedIssues([]);
    setError("");
    setSuccessMessage("");
    setRecordSearch("");
    setIssueSearch("");
    setCurrentPage(1);
  }

  // =====================================================
  // PREVIEW WORKBOOK
  // =====================================================

  async function handlePreview(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!file) {
      setError("Please select an Excel workbook first.");
      return;
    }

    setLoading(true);
    setError("");
    setSuccessMessage("");
    setResult(null);
    setSelectedIssues([]);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(
        `${API_URL}/api/wip-import/preview`,
        {
          method: "POST",
          credentials: "include",
          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message ||
            data.detail ||
            "Unable to validate the workbook."
        );
      }

      const previewData = data as PreviewResult;

      setResult({
        ...previewData,
        autoCorrections: previewData.autoCorrections ?? [],
        rowErrors: previewData.rowErrors ?? [],
        validRows: previewData.validRows ?? [],
      });

      setCurrentPage(1);
      setRecordSearch("");
      setIssueSearch("");

      await refreshDatabaseData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while uploading the workbook."
      );
    } finally {
      setLoading(false);
    }
  }

  // =====================================================
  // AUTO CORRECT
  // =====================================================

  async function handleAutoCorrect() {
    if (!file || selectedIssues.length === 0) return;

    setCorrectionLoading(true);
    setError("");
    setSuccessMessage("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      selectedIssues.forEach((id) => {
        formData.append("correction_ids", id);
      });

      const response = await fetch(
        `${API_URL}/api/wip-import/correct`,
        {
          method: "POST",
          credentials: "include",
          body: formData,
        }
      );

      if (!response.ok) {
        let message = "Unable to correct the workbook.";

        try {
          const data = await response.json();
          message = data.message || data.detail || message;
        } catch {}

        throw new Error(message);
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = downloadUrl;
      link.download = "wip_corrected.xlsx";

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(
        () => window.URL.revokeObjectURL(downloadUrl),
        1000
      );

      setSuccessMessage(
        `${selectedIssues.length} correction(s) applied. Your corrected workbook has been downloaded.`
      );

      setSelectedIssues([]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while correcting the workbook."
      );
    } finally {
      setCorrectionLoading(false);
    }
  }

  // =====================================================
  // DOWNLOAD ERROR REPORT
  // =====================================================

  async function handleDownloadErrorReport() {
    if (!file) {
      setError("Please upload a workbook first.");
      return;
    }

    setReportLoading(true);
    setError("");
    setSuccessMessage("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(
        `${API_URL}/api/wip-import/error-report`,
        {
          method: "POST",
          credentials: "include",
          body: formData,
        }
      );

      if (!response.ok) {
        let message = "Unable to generate the error report.";

        try {
          const data = await response.json();
          message = data.message || data.detail || message;
        } catch {}

        throw new Error(message);
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = downloadUrl;
      link.download = "wip_error_report.xlsx";

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(
        () => window.URL.revokeObjectURL(downloadUrl),
        1000
      );

      setSuccessMessage(
        "Your validation error report has been downloaded successfully."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while generating the error report."
      );
    } finally {
      setReportLoading(false);
    }
  }

  // =====================================================
  // EXPORT VALID RECORDS
  // =====================================================

  async function handleExportValidRecords() {
    if (!file || !result || result.validRows.length === 0) {
      setError("There are no valid records to export.");
      return;
    }

    setExportLoading(true);
    setError("");
    setSuccessMessage("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(
        `${API_URL}/api/wip-import/export-valid`,
        {
          method: "POST",
          credentials: "include",
          body: formData,
        }
      );

      if (!response.ok) {
        let message = "Unable to export valid records.";

        try {
          const data = await response.json();
          message = data.message || data.detail || message;
        } catch {}

        throw new Error(message);
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = downloadUrl;
      link.download = "wip_valid_records.xlsx";

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(
        () => window.URL.revokeObjectURL(downloadUrl),
        1000
      );

      setSuccessMessage(
        `${result.validRows.length} valid record(s) exported successfully.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while exporting valid records."
      );
    } finally {
      setExportLoading(false);
    }
  }

  // =====================================================
  // DATABASE ANALYTICS
  // =====================================================

  const totalValidations = validationHistory.length;

  const totalDatabaseRows = validationHistory.reduce(
    (sum, item) => sum + item.totalRows,
    0
  );

  const totalDatabaseValidRows = validationHistory.reduce(
    (sum, item) => sum + item.validRows,
    0
  );

  const totalDatabaseInvalidRows = validationHistory.reduce(
    (sum, item) => sum + item.invalidRows,
    0
  );

  const averageSuccessRate =
    totalValidations > 0
      ? validationHistory.reduce(
          (sum, item) => sum + item.successRate,
          0
        ) / totalValidations
      : 0;

  // =====================================================
  // ISSUE PROCESSING
  // =====================================================

  const displayIssues: DisplayIssue[] = result
    ? [
        ...result.autoCorrections.map((item) => ({
          key: item.id,
          rowNumber: item.rowNumber,
          column: item.column,
          message: item.message,
          kind: "auto" as const,
          correctionId: item.id,
          originalValue: item.originalValue,
          suggestedValue: item.suggestedValue,
        })),

        ...result.rowErrors.map((item, index) => ({
          key: `error-${item.rowNumber}-${item.column}-${index}`,
          rowNumber: item.rowNumber,
          column: item.column,
          message: item.message,
          kind: "attention" as const,
        })),
      ]
    : [];

  function isDuplicateIssue(item: DisplayIssue) {
    return (
      item.kind === "attention" &&
      item.message.toLowerCase().includes("duplicate")
    );
  }

  const autoCorrectableIssues = displayIssues.filter(
    (item) => item.kind === "auto"
  );

  const needsAttentionIssues = displayIssues.filter(
    (item) => item.kind === "attention"
  );

  const categoryFilteredIssues =
    issueFilter === "auto"
      ? autoCorrectableIssues
      : issueFilter === "attention"
        ? needsAttentionIssues
        : displayIssues;

  const filteredIssues = categoryFilteredIssues.filter((item) => {
    const query = issueSearch.trim().toLowerCase();

    return (
      item.column.toLowerCase().includes(query) ||
      item.message.toLowerCase().includes(query) ||
      String(item.rowNumber).includes(query)
    );
  });

  // =====================================================
  // VALID RECORD SEARCH AND SORT
  // =====================================================

  const filteredValidRows = result
    ? result.validRows.filter((row) => {
        const query = recordSearch.trim().toLowerCase();

        return (
          row.batchId.toLowerCase().includes(query) ||
          row.productionOrder.toLowerCase().includes(query)
        );
      })
    : [];

  const sortedValidRows = [...filteredValidRows].sort((a, b) => {
    let comparison = 0;

    if (sortBy === "batchId") {
      comparison = a.batchId.localeCompare(
        b.batchId,
        undefined,
        { numeric: true }
      );
    } else if (sortBy === "productionOrder") {
      comparison = a.productionOrder.localeCompare(
        b.productionOrder,
        undefined,
        { numeric: true }
      );
    } else {
      comparison = a.batchWeightKg - b.batchWeightKg;
    }

    return sortDirection === "asc" ? comparison : -comparison;
  });

  // =====================================================
  // PAGINATION
  // =====================================================

  const totalPages = Math.max(
    1,
    Math.ceil(sortedValidRows.length / pageSize)
  );

  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;

  const paginatedValidRows = sortedValidRows.slice(
    startIndex,
    startIndex + pageSize
  );

  const firstDisplayedRow =
    sortedValidRows.length === 0 ? 0 : startIndex + 1;

  const lastDisplayedRow = Math.min(
    startIndex + pageSize,
    sortedValidRows.length
  );

  function changeSorting(column: SortColumn) {
    if (sortBy === column) {
      setSortDirection((current) =>
        current === "asc" ? "desc" : "asc"
      );
    } else {
      setSortBy(column);
      setSortDirection("asc");
    }

    setCurrentPage(1);
  }

  function sortIndicator(column: SortColumn) {
    if (sortBy !== column) return "↕";
    return sortDirection === "asc" ? "↑" : "↓";
  }

  // =====================================================
  // CORRECTION SELECTION
  // =====================================================

  const selectedAutoCorrectableCount = selectedIssues.filter(
    (id) =>
      autoCorrectableIssues.some(
        (item) => item.correctionId === id
      )
  ).length;

  function toggleIssue(id: string) {
    setSelectedIssues((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );
  }

  function selectAllVisibleIssues() {
    const visibleCorrectionIds = filteredIssues
      .filter((item) => item.kind === "auto" && item.correctionId)
      .map((item) => item.correctionId as string);

    setSelectedIssues((current) => [
      ...new Set([...current, ...visibleCorrectionIds]),
    ]);
  }

  function deselectAllIssues() {
    setSelectedIssues([]);
  }

  // =====================================================
  // RENDER
  // =====================================================

  return (
    <div
      className={`app-layout ${
        rightPanelOpen
          ? "right-panel-open"
          : "right-panel-closed"
      }`}
    >
      {/* LEFT SIDEBAR */}

      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-logo">W</div>

          <div>
            <h2>WIP Preview</h2>
            <span>Import Management</span>
          </div>
        </div>

        <div className="sidebar-section-label">WORKSPACE</div>

        <nav className="sidebar-nav">
          <a className="nav-item active" href="#dashboard">
            <span>▦</span>
            Dashboard
          </a>

          <a className="nav-item" href="#upload">
            <span>⇧</span>
            Import workbook
          </a>

          <a className="nav-item" href="#valid-records">
            <span>▤</span>
            Valid records
          </a>

          <a className="nav-item" href="#data-issues">
            <span>⚑</span>
            Data quality
          </a>

          <a className="nav-item" href="#validation-history">
            <span>◷</span>
            Validation history
          </a>
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <span className="help-icon">?</span>

            <div>
              <strong>Need help?</strong>
              <small>Review your workbook data</small>
            </div>
          </div>

          <div className="sidebar-footer">
            WIP IMPORT PREVIEW · v1.0
          </div>
        </div>
      </aside>

      {/* CENTRE PANEL */}

      <div className="main-panel">
        <header className="topbar">
          <div className="topbar-breadcrumb">
            <span>Workspace</span>
            <span>/</span>
            <strong>Dashboard</strong>
          </div>

          <div className="topbar-actions">
            <div className="topbar-search">
              <span>⌕</span>

              <input
                placeholder="Search workspace..."
                aria-label="Search workspace"
              />

              <kbd>Ctrl K</kbd>
            </div>

            <button
              type="button"
              className="topbar-icon-button"
              aria-label="Notifications"
              title="Notifications"
            >
              ♧
            </button>

            <div className="admin-menu-wrapper">
              <button
                type="button"
                className="topbar-profile"
                onClick={() =>
                  setProfileMenuOpen((open) => !open)
                }
                aria-expanded={profileMenuOpen}
              >
                <span className="profile-avatar">
                  {profileLoading ? "..." : adminInitials}
                </span>

                <span className="topbar-profile-copy">
                  <strong>
                    {profileLoading
                      ? "Loading profile..."
                      : admin?.full_name || "Administrator"}
                  </strong>

                  <small>
                    {admin?.email || "Admin account"}
                  </small>
                </span>

                <span className="profile-chevron">
                  {profileMenuOpen ? "⌃" : "⌄"}
                </span>
              </button>

              {profileMenuOpen && (
                <div className="admin-dropdown">
                  <div className="admin-dropdown-profile">
                    <strong>
                      {admin?.full_name || "Administrator"}
                    </strong>

                    <small>
                      {admin?.email || "Profile unavailable"}
                    </small>
                  </div>

                  <div className="admin-dropdown-divider" />

                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setRightPanelOpen(true);
                    }}
                  >
                    <span>◉</span>
                    View profile
                  </button>

                  <button
                    type="button"
                    className="admin-logout-button"
                    onClick={handleLogout}
                    disabled={logoutLoading}
                  >
                    <span>↪</span>
                    {logoutLoading ? "Logging out..." : "Log out"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="page-shell" id="dashboard">
          {/* PAGE HEADER */}

          <header className="page-header">
            <div className="brand-mark">W</div>

            <div className="header-copy">
              <p className="eyebrow">DATA QUALITY WORKSPACE</p>

              <h1>WIP Import Preview</h1>

              <p className="page-description">
                Validate your dyehouse workbook and review which
                rows are ready to import.
              </p>
            </div>

            <div className="header-status">
              <BackendStatus />
            </div>
          </header>

          {/* DATABASE ANALYTICS */}

          <section className="stats-grid">
            <article className="stat-card">
              <span className="stat-label">Total validations</span>

              <strong className="stat-value">
                {historyLoading && validationHistory.length === 0
                  ? "..."
                  : totalValidations}
              </strong>

              <span className="stat-footnote">
                Saved validation records
              </span>
            </article>

            <article className="stat-card stat-valid">
              <span className="stat-label">Total valid rows</span>

              <strong className="stat-value">
                {historyLoading && validationHistory.length === 0
                  ? "..."
                  : totalDatabaseValidRows}
              </strong>

              <span className="stat-footnote">
                Across saved validations
              </span>
            </article>

            <article className="stat-card stat-invalid">
              <span className="stat-label">Total invalid rows</span>

              <strong className="stat-value">
                {historyLoading && validationHistory.length === 0
                  ? "..."
                  : totalDatabaseInvalidRows}
              </strong>

              <span className="stat-footnote">
                Across saved validations
              </span>
            </article>
          </section>

          {/* DATABASE PERFORMANCE */}

          <section className="data-card">
            <div className="table-heading">
              <div>
                <h2>Validation performance</h2>

                <p className="section-description">
                  Average success rate across saved workbook validations.
                </p>
              </div>

              <span className="count-pill count-good">
                {totalValidations} validations
              </span>
            </div>

            <strong className="stat-value">
              {averageSuccessRate.toFixed(2)}%
            </strong>

            <div
              style={{
                height: "9px",
                background: "#e9edf3",
                borderRadius: "10px",
                overflow: "hidden",
                marginTop: "14px",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${Math.min(100, Math.max(0, averageSuccessRate))}%`,
                  background: "#24966c",
                  borderRadius: "10px",
                  transition: "width 0.3s ease",
                }}
              />
            </div>

            <p className="stat-footnote" style={{ marginTop: "10px" }}>
              {totalDatabaseRows} total rows processed
            </p>
          </section>

          {/* VALIDATION HISTORY */}

          <section className="data-card" id="validation-history">
            <div className="table-heading">
              <div>
                <h2>Validation history</h2>

                <p className="section-description">
                  Previously uploaded workbooks and their validation results.
                </p>
              </div>

              <button
                type="button"
                className="primary-button"
                onClick={refreshDatabaseData}
                disabled={historyLoading || activityLoading}
              >
                {historyLoading ? "Refreshing..." : "Refresh history"}
              </button>
            </div>

            {historyError && (
              <div className="empty-state" role="alert">
                {historyError}
              </div>
            )}

            {historyLoading && validationHistory.length === 0 ? (
              <div className="empty-state">
                Loading validation history...
              </div>
            ) : validationHistory.length === 0 ? (
              <div className="empty-state">
                No validation history available yet.
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>File name</th>
                      <th>Date</th>
                      <th>Total rows</th>
                      <th>Valid</th>
                      <th>Invalid</th>
                      <th>Success rate</th>
                      <th>Status</th>
                      <th>Details</th>
                    </tr>
                  </thead>

                  <tbody>
                    {validationHistory.map((item) => (
                      <tr key={item.id}>
                        <td className="mono-cell">
                          {item.fileName}
                        </td>

                        <td>{formatDate(item.createdAt)}</td>
                        <td>{item.totalRows}</td>
                        <td>{item.validRows}</td>
                        <td>{item.invalidRows}</td>
                        <td>{item.successRate.toFixed(2)}%</td>

                        <td>
                          <span
                            className={
                              item.status === "completed"
                                ? "issue-type-auto"
                                : "issue-type-attention"
                            }
                          >
                            {item.status}
                          </span>
                        </td>

                        <td>
                          <button
                            type="button"
                            className="text-action-button"
                            onClick={() =>
                              fetchHistoryDetails(item.id)
                            }
                          >
                            View details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* VALIDATION DETAILS */}

          {(historyDetailsLoading || selectedHistory) && (
            <section className="data-card">
              {historyDetailsLoading ? (
                <div className="empty-state">
                  Loading validation details...
                </div>
              ) : selectedHistory ? (
                <>
                  <div className="table-heading">
                    <div>
                      <h2>Validation details</h2>

                      <p className="section-description">
                        {selectedHistory.fileName} ·{" "}
                        {formatDate(selectedHistory.createdAt)}
                      </p>
                    </div>

                    <button
                      type="button"
                      className="text-action-button"
                      onClick={() => setSelectedHistory(null)}
                    >
                      Close details ×
                    </button>
                  </div>

                  <section className="stats-grid">
                    <article className="stat-card">
                      <span className="stat-label">Total rows</span>

                      <strong className="stat-value">
                        {selectedHistory.totalRows}
                      </strong>
                    </article>

                    <article className="stat-card stat-valid">
                      <span className="stat-label">Valid rows</span>

                      <strong className="stat-value">
                        {selectedHistory.validRows}
                      </strong>
                    </article>

                    <article className="stat-card stat-invalid">
                      <span className="stat-label">Invalid rows</span>

                      <strong className="stat-value">
                        {selectedHistory.invalidRows}
                      </strong>
                    </article>
                  </section>

                  <h3 style={{ margin: "20px 0 12px" }}>
                    Saved validation errors
                  </h3>

                  {selectedHistory.errors.length === 0 ? (
                    <div className="empty-state success-empty">
                      No validation errors were recorded.
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Excel row</th>
                            <th>Column</th>
                            <th>Error description</th>
                            <th>Original value</th>
                            <th>Suggested correction</th>
                          </tr>
                        </thead>

                        <tbody>
                          {selectedHistory.errors.map((item) => (
                            <tr key={item.id}>
                              <td>{item.rowNumber}</td>
                              <td>{item.column}</td>
                              <td>{item.message}</td>
                              <td>{item.originalValue ?? "—"}</td>
                              <td>
                                {item.suggestedCorrection ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : null}
            </section>
          )}

          {/* UPLOAD WORKBOOK */}

          <section className="upload-card" id="upload">
            <div className="section-heading">
              <div>
                <p className="eyebrow">WORKBOOK</p>

                <h2>Upload an Excel file</h2>

                <p className="section-description">
                  Select an .xlsx workbook to run the import checks.
                </p>
              </div>

              <span className="file-type">.XLSX ONLY</span>
            </div>

            <form onSubmit={handlePreview}>
              <div
                className={`drop-zone${isDragging ? " is-dragging" : ""}${file ? " has-file" : ""}`}
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(event) => {
                  event.preventDefault();
                  setIsDragging(false);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setIsDragging(false);
                  selectFile(event.dataTransfer.files?.[0]);
                }}
              >
                <input
                  ref={inputRef}
                  className="file-input"
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={(event) =>
                    selectFile(event.target.files?.[0])
                  }
                />

                <div className="upload-icon">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4.5 15.5v3A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-3" />
                  </svg>
                </div>

                {file ? (
                  <>
                    <p className="drop-title">{file.name}</p>

                    <p className="drop-hint">
                      {formatFileSize(file.size)} · Ready to preview
                    </p>
                  </>
                ) : (
                  <>
                    <p className="drop-title">
                      Drag and drop your workbook here
                    </p>

                    <p className="drop-hint">
                      or choose a file from your computer
                    </p>
                  </>
                )}

                <button
                  className="browse-button"
                  type="button"
                  onClick={() => inputRef.current?.click()}
                >
                  {file ? "Choose another file" : "Browse files"}
                </button>

                <p className="file-note">
                  Excel workbook · .xlsx format
                </p>
              </div>

              <div className="upload-actions">
                <span className="privacy-note">
                  Your workbook is processed by the local validation API.
                </span>

                <button
                  className="primary-button"
                  type="submit"
                  disabled={!file || loading}
                >
                  {loading ? (
                    <>
                      <span className="spinner" />
                      Validating workbook...
                    </>
                  ) : (
                    "Preview workbook"
                  )}
                </button>
              </div>
            </form>
          </section>

          {/* ERROR MESSAGE */}

          {error && (
            <section className="message-card error-message" role="alert">
              <div className="message-icon">!</div>

              <div>
                <h2>Unable to complete operation</h2>
                <p>{error}</p>
              </div>
            </section>
          )}

          {/* SUCCESS MESSAGE */}

          {successMessage && (
            <section className="message-card success-message" role="status">
              <div className="message-icon">✓</div>

              <div>
                <h2>Operation completed</h2>
                <p>{successMessage}</p>
              </div>
            </section>
          )}

          {/* VALIDATION RESULTS */}

          {result ? (
            <>
              <section className="results-heading">
                <div>
                  <p className="eyebrow">VALIDATION REPORT</p>

                  <h2>Preview results</h2>

                  <p className="section-description">
                    Review the rows that passed validation and the issues
                    that need attention.
                  </p>
                </div>

                <div
                  className="results-actions"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    flexWrap: "wrap",
                  }}
                >
                  {result.validRows.length > 0 && (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={handleExportValidRecords}
                      disabled={exportLoading || !file}
                    >
                      {exportLoading
                        ? "Exporting records..."
                        : "Export valid records"}
                    </button>
                  )}

                  {result.rowErrors.length > 0 && (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={handleDownloadErrorReport}
                      disabled={reportLoading || !file}
                    >
                      {reportLoading
                        ? "Generating report..."
                        : "Download error report"}
                    </button>
                  )}

                  <span
                    className={`result-pill ${
                      result.summary.invalidRows === 0
                        ? "result-success"
                        : "result-warning"
                    }`}
                  >
                    {result.summary.invalidRows === 0
                      ? "All checks passed"
                      : "Review required"}
                  </span>
                </div>
              </section>

              {/* VALIDATION SUMMARY */}

              <section className="stats-grid">
                <article className="stat-card">
                  <span className="stat-label">Total rows</span>

                  <strong className="stat-value">
                    {result.summary.totalRows}
                  </strong>

                  <span className="stat-footnote">
                    Rows checked in workbook
                  </span>
                </article>

                <article className="stat-card stat-valid">
                  <span className="stat-label">Valid rows</span>

                  <strong className="stat-value">
                    {result.summary.validRows}
                  </strong>

                  <span className="stat-footnote">
                    Ready for import
                  </span>
                </article>

                <article className="stat-card stat-invalid">
                  <span className="stat-label">Invalid rows</span>

                  <strong className="stat-value">
                    {result.summary.invalidRows}
                  </strong>

                  <span className="stat-footnote">
                    Need your attention
                  </span>
                </article>
              </section>

              {/* VALID RECORDS */}

              <section className="data-card" id="valid-records">
                <div className="table-heading">
                  <div>
                    <h2>Valid rows</h2>

                    <p className="section-description">
                      Records that passed all validation checks.
                    </p>
                  </div>

                  <span className="count-pill count-good">
                    {filteredValidRows.length} rows
                  </span>
                </div>

                <div className="records-toolbar">
                  <div className="records-search">
                    <span className="search-icon">⌕</span>

                    <input
                      type="search"
                      placeholder="Search Batch ID or Production Order..."
                      value={recordSearch}
                      onChange={(event) => {
                        setRecordSearch(event.target.value);
                        setCurrentPage(1);
                      }}
                      aria-label="Search valid records"
                    />

                    {recordSearch && (
                      <button
                        type="button"
                        aria-label="Clear record search"
                        onClick={() => {
                          setRecordSearch("");
                          setCurrentPage(1);
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>

                  <label className="page-size-control">
                    Show

                    <select
                      value={pageSize}
                      onChange={(event) => {
                        setPageSize(Number(event.target.value));
                        setCurrentPage(1);
                      }}
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>

                    per page
                  </label>
                </div>

                {result.validRows.length === 0 ? (
                  <div className="empty-state">
                    No valid rows were found in this workbook.
                  </div>
                ) : filteredValidRows.length === 0 ? (
                  <div className="empty-state">
                    No records match your search.
                  </div>
                ) : (
                  <>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Excel row</th>

                            <th>
                              <button
                                type="button"
                                className="sort-button"
                                onClick={() =>
                                  changeSorting("batchId")
                                }
                              >
                                Batch ID {sortIndicator("batchId")}
                              </button>
                            </th>

                            <th>
                              <button
                                type="button"
                                className="sort-button"
                                onClick={() =>
                                  changeSorting("productionOrder")
                                }
                              >
                                Production order{" "}
                                {sortIndicator("productionOrder")}
                              </button>
                            </th>

                            <th className="numeric-cell">
                              <button
                                type="button"
                                className="sort-button"
                                onClick={() =>
                                  changeSorting("batchWeightKg")
                                }
                              >
                                Batch weight (kg){" "}
                                {sortIndicator("batchWeightKg")}
                              </button>
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {paginatedValidRows.map((row) => (
                            <tr key={row.rowNumber}>
                              <td>
                                <span className="row-number">
                                  {row.rowNumber}
                                </span>
                              </td>

                              <td className="mono-cell">
                                {row.batchId}
                              </td>

                              <td className="mono-cell">
                                {row.productionOrder}
                              </td>

                              <td className="numeric-cell">
                                {row.batchWeightKg.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="records-pagination">
                      <p>
                        Showing <strong>{firstDisplayedRow}</strong> to{" "}
                        <strong>{lastDisplayedRow}</strong> of{" "}
                        <strong>{sortedValidRows.length}</strong> records
                      </p>

                      <div className="pagination-buttons">
                        <button
                          type="button"
                          disabled={safeCurrentPage <= 1}
                          onClick={() =>
                            setCurrentPage((current) =>
                              Math.max(1, current - 1)
                            )
                          }
                        >
                          Previous
                        </button>

                        <span>
                          Page {safeCurrentPage} of {totalPages}
                        </span>

                        <button
                          type="button"
                          disabled={safeCurrentPage >= totalPages}
                          onClick={() =>
                            setCurrentPage((current) =>
                              Math.min(totalPages, current + 1)
                            )
                          }
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </section>

              {/* DATA QUALITY ISSUES */}

              <section className="data-card" id="data-issues">
                <div className="table-heading">
                  <div>
                    <h2>Data quality issues</h2>

                    <p className="section-description">
                      Review suggested corrections and issues that require
                      manual attention.
                    </p>
                  </div>

                  <span
                    className={`count-pill ${
                      displayIssues.length ? "count-bad" : "count-good"
                    }`}
                  >
                    {displayIssues.length} issues
                  </span>
                </div>

                <div className="issue-toolbar">
                  <div className="issue-filter-buttons">
                    <button
                      type="button"
                      className={issueFilter === "all" ? "active" : ""}
                      onClick={() => setIssueFilter("all")}
                    >
                      All ({displayIssues.length})
                    </button>

                    <button
                      type="button"
                      className={issueFilter === "auto" ? "active" : ""}
                      onClick={() => setIssueFilter("auto")}
                    >
                      Auto-correctable ({autoCorrectableIssues.length})
                    </button>

                    <button
                      type="button"
                      className={
                        issueFilter === "attention" ? "active" : ""
                      }
                      onClick={() => setIssueFilter("attention")}
                    >
                      Needs attention ({needsAttentionIssues.length})
                    </button>
                  </div>

                  {autoCorrectableIssues.length > 0 && (
                    <div className="issue-selection-actions">
                      <button
                        type="button"
                        className="text-action-button"
                        onClick={selectAllVisibleIssues}
                        disabled={
                          filteredIssues.filter(
                            (item) => item.kind === "auto"
                          ).length === 0
                        }
                      >
                        Select visible
                      </button>

                      <button
                        type="button"
                        className="text-action-button"
                        onClick={deselectAllIssues}
                        disabled={selectedIssues.length === 0}
                      >
                        Clear selection
                      </button>
                    </div>
                  )}
                </div>

                <div className="issue-search-wrapper">
                  <input
                    type="search"
                    className="issue-search-input"
                    placeholder="Search issues by row, column or description..."
                    value={issueSearch}
                    onChange={(event) =>
                      setIssueSearch(event.target.value)
                    }
                    aria-label="Search validation issues"
                  />

                  {issueSearch && (
                    <button
                      type="button"
                      className="text-action-button"
                      onClick={() => setIssueSearch("")}
                    >
                      Clear search
                    </button>
                  )}
                </div>

                {selectedAutoCorrectableCount > 0 && (
                  <div className="selected-corrections-bar">
                    <span>
                      {selectedAutoCorrectableCount} correction(s) selected
                    </span>

                    <button
                      type="button"
                      className="primary-button"
                      onClick={handleAutoCorrect}
                      disabled={correctionLoading}
                    >
                      {correctionLoading
                        ? "Applying corrections..."
                        : "Auto-correct selected"}
                    </button>
                  </div>
                )}

                {displayIssues.length === 0 ? (
                  <div className="empty-state success-empty">
                    No validation issues found. Your workbook passed all
                    checks.
                  </div>
                ) : filteredIssues.length === 0 ? (
                  <div className="empty-state">
                    No issues match your current search or filter.
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Excel row</th>
                          <th>Column</th>
                          <th>Issue / suggestion</th>
                          <th>Type</th>
                          <th>Correction</th>
                        </tr>
                      </thead>

                      <tbody>
                        {filteredIssues.map((item) => (
                          <tr
                            key={item.key}
                            style={
                              isDuplicateIssue(item)
                                ? {
                                    backgroundColor: "#fff1f0",
                                    borderLeft: "3px solid #dc5555",
                                  }
                                : undefined
                            }
                          >
                            <td>
                              <span
                                className={`row-number ${
                                  item.kind === "attention"
                                    ? "row-number-error"
                                    : ""
                                }`}
                              >
                                {item.rowNumber}
                              </span>
                            </td>

                            <td>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "8px",
                                  flexWrap: "wrap",
                                }}
                              >
                                <span>{item.column}</span>

                                {isDuplicateIssue(item) && (
                                  <span
                                    style={{
                                      padding: "4px 9px",
                                      borderRadius: "5px",
                                      backgroundColor: "#fde2e0",
                                      color: "#b42318",
                                      fontSize: "11px",
                                      fontWeight: 700,
                                    }}
                                  >
                                    DUPLICATE
                                  </span>
                                )}
                              </div>
                            </td>

                            <td>
                              <div className="issue-description">
                                <span>{item.message}</span>

                                {item.kind === "auto" && (
                                  <div className="correction-preview">
                                    <span className="original-value">
                                      {item.originalValue}
                                    </span>

                                    <span>→</span>

                                    <span className="suggested-value">
                                      {item.suggestedValue}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </td>

                            <td>
                              {item.kind === "auto" ? (
                                <span className="issue-type-auto">
                                  Auto-correctable
                                </span>
                              ) : isDuplicateIssue(item) ? (
                                <span
                                  style={{
                                    display: "inline-block",
                                    padding: "5px 10px",
                                    borderRadius: "5px",
                                    backgroundColor: "#fde2e0",
                                    color: "#b42318",
                                    fontSize: "12px",
                                    fontWeight: 600,
                                  }}
                                >
                                  Duplicate record
                                </span>
                              ) : (
                                <span className="issue-type-attention">
                                  Manual attention
                                </span>
                              )}
                            </td>

                            <td>
                              {item.kind === "auto" &&
                              item.correctionId ? (
                                <input
                                  type="checkbox"
                                  checked={selectedIssues.includes(
                                    item.correctionId
                                  )}
                                  onChange={() =>
                                    toggleIssue(item.correctionId!)
                                  }
                                  aria-label={`Select correction for row ${item.rowNumber}, ${item.column}`}
                                />
                              ) : (
                                <span className="manual-action-label">
                                  Review manually
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          ) : (
            !error && (
              <section className="empty-dashboard">
                <div className="empty-dashboard-icon">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path d="M7 3.75h7l4 4v12.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" />
                    <path d="M14 4v4h4M8.5 13h7M8.5 16.5h7" />
                  </svg>
                </div>

                <h2>Your validation report will appear here</h2>

                <p>
                  Upload a WIP workbook and select{" "}
                  <strong>Preview workbook</strong> to see the results.
                </p>
              </section>
            )
          )}

          <footer className="page-footer">
            <span>WIP Import Preview</span>
            <span>Workbook validation workspace</span>
          </footer>
        </main>
      </div>

      {/* RIGHT PROFILE PANEL */}

      {rightPanelOpen && (
        <aside className="right-panel">
          <div className="right-panel-header">
            <h2>Administrator profile</h2>

            <button
              type="button"
              onClick={() => setRightPanelOpen(false)}
              aria-label="Close right panel"
              title="Close panel"
            >
              ×
            </button>
          </div>

          {/* REAL ADMIN PROFILE */}

          <section className="profile-card">
            <div className="profile-avatar profile-avatar-large">
              {profileLoading ? "..." : adminInitials}
            </div>

            <h3>
              {profileLoading
                ? "Loading profile..."
                : admin?.full_name || "Profile unavailable"}
            </h3>

            <p>
              {admin?.email || "Email unavailable"}
            </p>

            <span className="profile-role">
              {admin?.role || "Administrator"}
            </span>

            {admin?.created_at && (
              <small className="profile-created-date">
                Account created: {formatDate(admin.created_at)}
              </small>
            )}

            <button
              type="button"
              className="profile-logout-button"
              onClick={handleLogout}
              disabled={logoutLoading || profileLoading}
            >
              {logoutLoading ? "Logging out..." : "Log out"}
            </button>
          </section>

          {/* SYSTEM STATUS */}

          <section className="right-panel-section">
            <h3>System status</h3>

            <div className="system-status-card">
              <BackendStatus />
              <p>Local validation API connection</p>
            </div>
          </section>

          {/* RECENT ACTIVITY */}

          <section className="right-panel-section">
            <h3>Recent activity</h3>

            {activityLoading ? (
              <p>Loading activity...</p>
            ) : activities.length === 0 ? (
              <p>No recent activity available.</p>
            ) : (
              activities.slice(0, 5).map((item) => (
                <div className="activity-item" key={item.id}>
                  <span className="activity-dot activity-success" />

                  <div>
                    <strong>{item.action}</strong>
                    <small>{item.description}</small>
                    <small>{formatDate(item.createdAt)}</small>
                  </div>
                </div>
              ))
            )}
          </section>

          {/* WORKBOOK SUMMARY */}

          <section className="right-panel-section">
            <h3>Current workbook summary</h3>

            <div className="panel-stat-row">
              <span>Total records</span>
              <strong>{result?.summary.totalRows ?? "—"}</strong>
            </div>

            <div className="panel-stat-row">
              <span>Valid records</span>
              <strong>{result?.summary.validRows ?? "—"}</strong>
            </div>

            <div className="panel-stat-row">
              <span>Invalid records</span>
              <strong>{result?.summary.invalidRows ?? "—"}</strong>
            </div>

            <div className="panel-stat-row">
              <span>Auto-corrections</span>
              <strong>{result?.autoCorrections.length ?? "—"}</strong>
            </div>
          </section>

          {/* DATABASE SUMMARY */}

          <section className="right-panel-section">
            <h3>Database summary</h3>

            <div className="panel-stat-row">
              <span>Total validations</span>
              <strong>{totalValidations}</strong>
            </div>

            <div className="panel-stat-row">
              <span>Total rows processed</span>
              <strong>{totalDatabaseRows}</strong>
            </div>

            <div className="panel-stat-row">
              <span>Average success rate</span>
              <strong>{averageSuccessRate.toFixed(2)}%</strong>
            </div>
          </section>

          <div className="right-panel-footer">
            <span className="footer-status-dot" />
            Local workspace
          </div>
        </aside>
      )}

      {/* OPEN RIGHT PANEL */}

      {!rightPanelOpen && (
        <button
          type="button"
          className="open-right-panel"
          onClick={() => setRightPanelOpen(true)}
          aria-label="Open right information panel"
          title="Open profile panel"
        >
          ◧
        </button>
      )}
    </div>
  );
}
