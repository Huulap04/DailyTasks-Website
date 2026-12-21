import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import API from "../../api.js";
import "./Home.css";
import "./sidebar.css";
import { useAuth } from "../../Context/useAuth";
import TodoFilter from "../../components/TodoFilter.jsx";
import TodoModal from "../../components/TodoModal.jsx";
import TodoDetail from "../../components/TodoDetail.jsx";
import AppLogo from "../../components/AppLogo.jsx";
import TaskStats from "../../components/TaskStats.jsx";
import TaskRow from "../../components/TaskRow.jsx";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";
import {
  cacheServerTodos,
  getCachedTodos,
  getPendingTodoMutations,
  makeClientId,
  queueTodoCreate,
  queueTodoDelete,
  queueTodoUpdate,
  removeCachedTodo,
  upsertCachedTodo,
} from "../../offline/offlineTodoStore.js";
import { syncPendingTodos } from "../../offline/syncTodos.js";

const PAGE_SIZE = 8;
const priorityOrder = { Cao: 0, "Trung bình": 1, Thấp: 2 };

const getErrorMessage = (error, fallback) =>
  error.response?.data?.message || fallback;

const isToday = (date) => {
  const now = new Date();
  return date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate();
};

const isOverdue = (todo) =>
  !todo.completed && todo.reminder && new Date(todo.reminder) < new Date();

function Home() {
  const navigate = useNavigate();
  const { user, logout, token } = useAuth();
  const userId = user?.id;
  const [todos, setTodos] = useState([]);
  const [filterType, setFilterType] = useState("all");
  const [priority, setPriority] = useState("all");
  const [category, setCategory] = useState("all");
  const [deadline, setDeadline] = useState("all");
  const [sortBy, setSortBy] = useState("created_desc");
  const [keyword, setKeyword] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [darkMode, setDarkMode] = useState(
    () => localStorage.getItem("darkMode") === "true"
  );
  const [selectedTodo, setSelectedTodo] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [isBulkMode, setIsBulkMode] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [deleteRequest, setDeleteRequest] = useState(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncError, setSyncError] = useState("");
  const [undoTodo, setUndoTodo] = useState(null);
  const undoTimer = useRef(null);
  const searchInputRef = useRef(null);
  const syncInProgress = useRef(false);
  const accountMenuRef = useRef(null);
  const accountButtonRef = useRef(null);

  const loadTodos = useCallback(async () => {
    setIsLoading(true);
    setLoadError("");

    try {
      if (!navigator.onLine) {
        setTodos(await getCachedTodos(userId));
        setPendingCount((await getPendingTodoMutations(userId)).length);
        setIsOnline(false);
        return;
      }

      const res = await API.get("/todos");
      await cacheServerTodos(userId, res.data);
      setTodos(await getCachedTodos(userId));
      setPendingCount((await getPendingTodoMutations(userId)).length);
      setIsOnline(true);
    } catch (error) {
      if (!error.response) {
        try {
          setTodos(await getCachedTodos(userId));
          setPendingCount((await getPendingTodoMutations(userId)).length);
          setIsOnline(false);
        } catch (storageError) {
          setLoadError("Không thể đọc dữ liệu đã lưu trên thiết bị.");
          console.error("Could not load cached todos:", storageError);
        }
      } else {
        setLoadError(getErrorMessage(error, "Không thể tải danh sách công việc."));
      }
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  const syncQueuedChanges = useCallback(async () => {
    if (!token || !userId || !navigator.onLine || syncInProgress.current) return;

    syncInProgress.current = true;
    try {
      const pending = await getPendingTodoMutations(userId);
      if (pending.length === 0) return;

      await syncPendingTodos(userId);
      setSyncError("");
      setIsOnline(true);
      await loadTodos();
    } catch (error) {
      if (!error.response) setIsOnline(false);
      setSyncError(
        getErrorMessage(error, "Không thể đồng bộ công việc đang chờ."),
      );
      setPendingCount((await getPendingTodoMutations(userId)).length);
    } finally {
      syncInProgress.current = false;
    }
  }, [loadTodos, token, userId]);

  useEffect(() => {
    if (!token) {
      navigate("/login", { replace: true });
      return;
    }

    let active = true;
    const initialize = async () => {
      await loadTodos();
      if (active && navigator.onLine) await syncQueuedChanges();
    };
    initialize();
    return () => {
      active = false;
    };
  }, [loadTodos, navigate, syncQueuedChanges, token]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      syncQueuedChanges();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [syncQueuedChanges]);

  useEffect(() => {
    if (!isAccountMenuOpen) return undefined;

    const closeOnOutsidePress = (event) => {
      if (!accountMenuRef.current?.contains(event.target)) {
        setIsAccountMenuOpen(false);
      }
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setIsAccountMenuOpen(false);
        accountButtonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", closeOnOutsidePress);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePress);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isAccountMenuOpen]);

  const refreshCachedTodos = async () => {
    setTodos(await getCachedTodos(userId));
    setPendingCount((await getPendingTodoMutations(userId)).length);
  };
  const isOffline = !isOnline || !navigator.onLine;

  useEffect(() => {
    localStorage.setItem("darkMode", String(darkMode));
  }, [darkMode]);

  useEffect(() => () => clearTimeout(undoTimer.current), []);

  const addTodo = async (data) => {
    setActionError("");
    const todoData = {
      title: data.title,
      note: data.note || null,
      reminder: data.reminder || null,
      priority: data.priority || "Trung bình",
      category: data.category || "Khác",
    };

    if (isOffline) {
      try {
        await queueTodoCreate(user.id, todoData);
        await refreshCachedTodos();
        return true;
      } catch (error) {
        setActionError("Không thể lưu công việc trên thiết bị.");
        console.error("Could not queue offline todo:", error);
        return false;
      }
    }

    try {
      await API.post("/todos", {
        ...todoData,
        clientId: makeClientId(),
      });
      await loadTodos();
      return true;
    } catch (error) {
      setActionError(getErrorMessage(error, "Không thể thêm công việc."));
      return false;
    }
  };

  const toggleTodo = async (id, completed) => {
    setActionError("");
    const nextCompleted = !completed;
    if (isOffline) {
      try {
        await queueTodoUpdate(user.id, id, "toggle", { completed: nextCompleted });
        await refreshCachedTodos();
        return true;
      } catch (error) {
        setActionError("Không thể lưu thay đổi trên thiết bị.");
        console.error("Could not queue offline todo update:", error);
        return false;
      }
    }

    try {
      const todo = todos.find((item) => item.id === id);
      await API.put(`/todos/${todo?.remoteId || id}`, { completed: nextCompleted });
      const updatedTodo = { ...todo, completed: nextCompleted };
      setTodos((currentTodos) => currentTodos.map((item) => (
        item.id === id ? updatedTodo : item
      )));
      await upsertCachedTodo(user.id, updatedTodo);
      return true;
    } catch (error) {
      setActionError(getErrorMessage(error, "Không thể cập nhật công việc."));
      return false;
    }
  };

  const deleteTodo = async (id, { confirm = true, allowUndo = true } = {}) => {
    const todoToDelete = todos.find((todo) => todo.id === id);
    if (!todoToDelete) return false;
    if (confirm) {
      setDeleteRequest({ type: "single", todo: todoToDelete });
      return false;
    }

    setActionError("");
    if (isOffline) {
      try {
        await queueTodoDelete(user.id, id);
        await refreshCachedTodos();
        setSelectedIds((currentIds) => currentIds.filter((todoId) => todoId !== id));
        if (allowUndo) {
          clearTimeout(undoTimer.current);
          setUndoTodo(todoToDelete);
          undoTimer.current = setTimeout(() => setUndoTodo(null), 6000);
        }
        return true;
      } catch (error) {
        setActionError("Không thể xóa công việc đã lưu trên thiết bị.");
        console.error("Could not queue offline todo deletion:", error);
        return false;
      }
    }

    try {
      await API.delete(`/todos/${todoToDelete.remoteId || id}`);
      await removeCachedTodo(user.id, id);
      setTodos((currentTodos) => currentTodos.filter((todo) => todo.id !== id));
      setSelectedIds((currentIds) => currentIds.filter((todoId) => todoId !== id));

      if (allowUndo) {
        clearTimeout(undoTimer.current);
        setUndoTodo(todoToDelete);
        undoTimer.current = setTimeout(() => setUndoTodo(null), 6000);
      }
      return true;
    } catch (error) {
      setActionError(getErrorMessage(error, "Không thể xóa công việc."));
      return false;
    }
  };

  const undoDelete = async () => {
    if (!undoTodo) return;
    const todoToRestore = undoTodo;
    setUndoTodo(null);
    clearTimeout(undoTimer.current);

    try {
      const restoredTodo = {
        title: todoToRestore.title,
        note: todoToRestore.note,
        reminder: todoToRestore.reminder,
        priority: todoToRestore.priority,
        category: todoToRestore.category,
      };
      if (isOffline) {
        await queueTodoCreate(user.id, restoredTodo);
        await refreshCachedTodos();
        return;
      }

      const response = await API.post("/todos", {
        ...restoredTodo,
        clientId: makeClientId(),
      });
      await upsertCachedTodo(user.id, response.data.todo);
      setTodos((currentTodos) => [response.data.todo, ...currentTodos]);
    } catch (error) {
      setActionError(getErrorMessage(error, "Không thể khôi phục công việc."));
    }
  };

  const editTodo = async (id, data) => {
    setActionError("");
    if (isOffline) {
      try {
        await queueTodoUpdate(user.id, id, "edit", data);
        await refreshCachedTodos();
        setSelectedTodo(null);
        return true;
      } catch (error) {
        setActionError("Không thể lưu thay đổi trên thiết bị.");
        console.error("Could not queue offline todo edit:", error);
        return false;
      }
    }

    try {
      const todo = todos.find((item) => item.id === id);
      const response = await API.patch(`/todos/${todo?.remoteId || id}`, data);
      const updatedTodo = {
        ...response.data.todo,
        id: String(response.data.todo.id),
        remoteId: response.data.todo.id,
      };
      setTodos((currentTodos) => currentTodos.map((todo) => (
        todo.id === id ? updatedTodo : todo
      )));
      await upsertCachedTodo(user.id, updatedTodo);
      setSelectedTodo(null);
      return true;
    } catch (error) {
      setActionError(getErrorMessage(error, "Không thể lưu thay đổi."));
      return false;
    }
  };

  const filteredTodos = useMemo(() => {
    const now = new Date();
    return todos
      .filter((todo) => filterType === "all" || (filterType === "active" ? !todo.completed : todo.completed))
      .filter((todo) => priority === "all" || todo.priority === priority)
      .filter((todo) => category === "all" || todo.category === category)
      .filter((todo) => todo.title.toLowerCase().includes(keyword.toLowerCase()))
      .filter((todo) => {
        if (deadline === "all") return true;
        if (deadline === "none") return !todo.reminder;
        if (!todo.reminder) return false;
        const reminder = new Date(todo.reminder);
        if (deadline === "overdue") return isOverdue(todo);
        if (deadline === "today") return isToday(reminder);
        return reminder >= now && !isToday(reminder);
      })
      .sort((first, second) => {
        if (sortBy === "priority_desc") {
          return (priorityOrder[first.priority] ?? 3) - (priorityOrder[second.priority] ?? 3);
        }
        if (sortBy === "reminder_asc") {
          return new Date(first.reminder || "9999-12-31") - new Date(second.reminder || "9999-12-31");
        }
        if (sortBy === "title_asc") return first.title.localeCompare(second.title, "vi");
        return new Date(second.created_at) - new Date(first.created_at);
      });
  }, [category, deadline, filterType, keyword, priority, sortBy, todos]);

  const totalPages = Math.max(1, Math.ceil(filteredTodos.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedTodos = filteredTodos.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const allVisibleSelected = paginatedTodos.length > 0 && paginatedTodos.every((todo) => selectedIds.includes(todo.id));
  const overdueCount = todos.filter(isOverdue).length;
  const activeCount = todos.filter((todo) => !todo.completed).length;

  const toggleSelection = (id) => {
    setSelectedIds((currentIds) => (
      currentIds.includes(id) ? currentIds.filter((todoId) => todoId !== id) : [...currentIds, id]
    ));
  };

  const toggleVisibleSelection = () => {
    const visibleIds = paginatedTodos.map((todo) => todo.id);
    setSelectedIds((currentIds) => (
      allVisibleSelected
        ? currentIds.filter((id) => !visibleIds.includes(id))
        : [...new Set([...currentIds, ...visibleIds])]
    ));
  };

  const completeSelected = async () => {
    const todoIds = selectedIds.filter((id) => todos.some((todo) => todo.id === id && !todo.completed));
    if (todoIds.length === 0) return;
    setActionError("");
    if (isOffline) {
      try {
        await Promise.all(todoIds.map((id) =>
          queueTodoUpdate(user.id, id, "toggle", { completed: true }),
        ));
        await refreshCachedTodos();
        setSelectedIds([]);
        return;
      } catch (error) {
        setActionError("Không thể lưu các thay đổi trên thiết bị.");
        console.error("Could not queue offline bulk completion:", error);
        return;
      }
    }

    try {
      const selectedTodos = todos.filter((todo) => todoIds.includes(todo.id));
      await Promise.all(selectedTodos.map((todo) =>
        API.put(`/todos/${todo.remoteId || todo.id}`, { completed: true }),
      ));
      await Promise.all(selectedTodos.map((todo) =>
        upsertCachedTodo(user.id, { ...todo, completed: true }),
      ));
      setTodos((currentTodos) => currentTodos.map((todo) => (
        todoIds.includes(todo.id) ? { ...todo, completed: true } : todo
      )));
      setSelectedIds([]);
    } catch (error) {
      setActionError(getErrorMessage(error, "Không thể hoàn thành các công việc đã chọn."));
      loadTodos();
    }
  };

  const deleteSelected = async () => {
    if (selectedIds.length === 0) return;
    setDeleteRequest({ type: "multiple", count: selectedIds.length });
  };

  const confirmDelete = async () => {
    if (!deleteRequest) return;
    if (deleteRequest.type === "single") {
      const request = deleteRequest;
      setDeleteRequest(null);
      await deleteTodo(request.todo.id, { confirm: false });
      return;
    }

    setDeleteRequest(null);
    setActionError("");
    if (isOffline) {
      try {
        await Promise.all(selectedIds.map((id) => queueTodoDelete(user.id, id)));
        await refreshCachedTodos();
        setSelectedIds([]);
        return;
      } catch (error) {
        setActionError("Không thể xóa các công việc đã lưu trên thiết bị.");
        console.error("Could not queue offline bulk deletion:", error);
        return;
      }
    }

    try {
      const selectedTodos = todos.filter((todo) => selectedIds.includes(todo.id));
      await Promise.all(selectedTodos.map((todo) =>
        API.delete(`/todos/${todo.remoteId || todo.id}`),
      ));
      await Promise.all(selectedIds.map((id) => removeCachedTodo(user.id, id)));
      setTodos((currentTodos) => currentTodos.filter((todo) => !selectedIds.includes(todo.id)));
      setSelectedIds([]);
    } catch (error) {
      setActionError(getErrorMessage(error, "Không thể xóa các công việc đã chọn."));
      loadTodos();
    }
  };

  const exitBulkMode = () => {
    setSelectedIds([]);
    setIsBulkMode(false);
  };

  const completedCount = todos.filter((todo) => todo.completed).length;

  return (
    <main className={`workspace ${darkMode ? "workspace--dark" : ""} ${isSidebarCollapsed ? "workspace--sidebar-collapsed" : ""}`}>
      <aside className="workspace-sidebar">
        <div className="sidebar-brand"><AppLogo /><button className="sidebar-toggle" type="button" aria-label="Thu gọn điều hướng" onClick={() => setIsSidebarCollapsed((current) => !current)}><i className="fa-solid fa-chevron-left" /></button></div>
        <p className={`sync-status ${isOffline ? "sync-status--offline" : pendingCount ? "sync-status--pending" : ""}`}>
          <i className={`fa-solid ${isOffline ? "fa-wifi" : pendingCount ? "fa-arrows-rotate" : "fa-circle-check"}`} />
          {isOffline ? "Ngoại tuyến" : pendingCount ? `Chờ đồng bộ (${pendingCount})` : "Đã đồng bộ"}
        </p>
        <p className="sidebar-label">Không gian làm việc</p>
        <nav className="sidebar-nav" aria-label="Điều hướng công việc">
          <button className="is-active" type="button"><i className="fa-regular fa-calendar-days" />Hôm nay</button>
          <button type="button" onClick={() => setIsBulkMode(true)}><i className="fa-solid fa-list-check" />Thao tác hàng loạt</button>
          <button type="button" onClick={() => setShowModal(true)}><i className="fa-solid fa-circle-plus" />Thêm công việc</button>
        </nav>
        <div className="sidebar-account"><span className="avatar">{(user?.username || "U").slice(0, 1).toUpperCase()}</span><span><strong>{user?.username || "Thành viên"}</strong><small>{user?.email || "Tài khoản Daily Tasks"}</small></span></div>
      </aside>

      <section className="workspace-main">
        <header className="workspace-topbar">
          <div className="mobile-logo" aria-label="Daily Tasks"><AppLogo compact /></div>
          <nav className="workspace-tabs" aria-label="Chế độ xem"><button className="is-active" type="button">Hôm nay</button><button type="button">Sắp tới</button><button type="button">Đã xong</button></nav>
          <div className="topbar-actions">
            <button className="icon-button workspace-search-button" type="button" aria-label="Tìm kiếm công việc" onClick={() => searchInputRef.current?.focus()}><i className="fa-solid fa-magnifying-glass" /></button>
            <button className="icon-button" type="button" aria-label={darkMode ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"} onClick={() => setDarkMode((current) => !current)}><i className={darkMode ? "fa-solid fa-sun" : "fa-solid fa-moon"} /></button>
            <div className="account-menu" ref={accountMenuRef}>
              <button
                ref={accountButtonRef}
                className="account-button"
                type="button"
                aria-label="Mở thông tin tài khoản"
                aria-haspopup="dialog"
                aria-expanded={isAccountMenuOpen}
                aria-controls="account-menu-panel"
                onClick={() => setIsAccountMenuOpen((isOpen) => !isOpen)}
              >
                <span className="avatar">{(user?.username || "U").slice(0, 1).toUpperCase()}</span>
                <span className="account-button__label">Tài khoản</span>
                <i className={`account-button__chevron fa-solid ${isAccountMenuOpen ? "fa-chevron-up" : "fa-chevron-down"}`} aria-hidden="true" />
              </button>
              {isAccountMenuOpen && (
                <section
                  className="account-menu__panel"
                  id="account-menu-panel"
                  role="dialog"
                  aria-label="Thông tin tài khoản"
                >
                  <div className="account-menu__profile">
                    <span className="avatar">{(user?.username || "U").slice(0, 1).toUpperCase()}</span>
                    <span>
                      <strong>{user?.username || "Thành viên"}</strong>
                      <small>{user?.email || "Tài khoản Daily Tasks"}</small>
                    </span>
                  </div>
                  <button
                    className="account-menu__logout"
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      logout();
                      navigate("/login", { replace: true });
                    }}
                  >
                    <i className="fa-solid fa-arrow-right-from-bracket" aria-hidden="true" />
                    Đăng xuất
                  </button>
                </section>
              )}
            </div>
          </div>
        </header>

        <div className="workspace-content" aria-busy={isLoading}>
          <section className="workspace-intro"><div><p>Không gian cá nhân</p><h1>Chào {user?.username || "bạn"}, hôm nay làm gì?</h1></div><span>{new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long" })}</span></section>
          <div className={`workspace-banner ${isOffline ? "workspace-banner--offline" : ""}`}>
            <span>
              <i className={`fa-solid ${isOffline ? "fa-wifi" : "fa-cloud-arrow-up"}`} />
              {isOffline
                ? "Ngoại tuyến • Thay đổi sẽ đồng bộ khi có mạng"
                : pendingCount
                  ? `Đang chờ đồng bộ ${pendingCount} thay đổi`
                  : "Đồng bộ đám mây • Trực tuyến"}
            </span>
            <span className="workspace-banner__hint">
              {isOffline ? "Dữ liệu được lưu trên thiết bị này" : "Mọi thay đổi được lưu tự động"}
            </span>
            {!isOnline && navigator.onLine && (
              <button
                className="workspace-banner__retry"
                type="button"
                onClick={pendingCount ? syncQueuedChanges : loadTodos}
              >
                Thử kết nối lại
              </button>
            )}
          </div>

          <TaskStats activeCount={activeCount} completedCount={completedCount} overdueCount={overdueCount} totalCount={todos.length} />

          <section className="task-board ds-card">
            <div className="task-board__controls">
              <label className="task-search"><i className="fa-solid fa-magnifying-glass" /><input ref={searchInputRef} type="search" placeholder="Tìm kiếm công việc nhanh..." aria-label="Tìm kiếm công việc" value={keyword} onChange={(event) => setKeyword(event.target.value)} /></label>
              <div className="task-board__actions">
                <div className="more-actions"><button className="icon-button" type="button" aria-label="Mở thêm thao tác" aria-expanded={isMoreMenuOpen} onClick={() => setIsMoreMenuOpen((isOpen) => !isOpen)}><i className="fa-solid fa-ellipsis" /></button>{isMoreMenuOpen && <div className="more-actions-menu" role="menu"><button type="button" role="menuitem" onClick={() => { setIsBulkMode(true); setIsMoreMenuOpen(false); }}><i className="fa-regular fa-square-check" />Chọn nhiều công việc</button></div>}</div>
                <button className="mobile-filter-button" type="button" aria-expanded={isFiltersOpen} onClick={() => setIsFiltersOpen((isOpen) => !isOpen)}><i className="fa-solid fa-sliders" />Lọc</button>
                <button className="primary-button ds-button ds-button--primary" type="button" onClick={() => setShowModal(true)}><i className="fa-solid fa-plus" />Thêm công việc</button>
              </div>
            </div>
            <div className={`task-board__filters ${isFiltersOpen ? "is-open" : ""}`}><TodoFilter {...{ filterType, setFilterType, priority, setPriority, category, setCategory, deadline, setDeadline, sortBy, setSortBy }} /></div>

            {isBulkMode && <div className="bulk-toolbar"><strong>{selectedIds.length ? `Đã chọn ${selectedIds.length} công việc` : "Chọn các công việc cần thao tác"}</strong><div><button type="button" disabled={!selectedIds.length} onClick={completeSelected}><i className="fa-solid fa-check" />Hoàn thành</button><button className="danger" type="button" disabled={!selectedIds.length} onClick={deleteSelected}><i className="fa-solid fa-trash" />Xóa</button><button type="button" onClick={exitBulkMode}>Xong</button></div></div>}
            {actionError && <p className="todo-feedback" role="alert">{actionError}</p>}
            {syncError && <p className="todo-feedback" role="status">{syncError} Sẽ thử đồng bộ lại khi có kết nối.</p>}

            <div className="task-list-header"><div className="task-view-tabs"><span className="is-active">Tất cả ({filteredTodos.length})</span><span>Đang làm ({activeCount})</span><span>Đã xong ({completedCount})</span></div><span>Sắp xếp: <strong>{sortBy === "reminder_asc" ? "Hạn gần nhất" : "Mới tạo"}</strong></span></div>
            <ul className="task-list">
              {isLoading && <li className="empty-todo">Đang tải công việc...</li>}
              {!isLoading && loadError && <li className="empty-todo error-state" role="alert"><span>{loadError}</span><button type="button" onClick={loadTodos}>Thử lại</button></li>}
              {!isLoading && !loadError && filteredTodos.length === 0 && <li className="empty-todo"><i className="fa-regular fa-clipboard" />{todos.length === 0 ? "Chưa có công việc nào. Hãy thêm công việc đầu tiên!" : "Không có công việc phù hợp."}</li>}
              {!isLoading && !loadError && isBulkMode && paginatedTodos.length > 0 && <li className="select-all-row"><label><input type="checkbox" checked={allVisibleSelected} onChange={toggleVisibleSelection} />Chọn tất cả trên trang này</label></li>}
              {!isLoading && !loadError && paginatedTodos.map((todo) => <TaskRow key={todo.id} todo={todo} isOverdue={isOverdue(todo)} isBulkMode={isBulkMode} isSelected={selectedIds.includes(todo.id)} onToggle={() => toggleTodo(todo.id, todo.completed)} onSelect={() => toggleSelection(todo.id)} onOpen={() => setSelectedTodo(todo)} onDelete={() => deleteTodo(todo.id)} />)}
            </ul>
            {!isLoading && !loadError && filteredTodos.length > PAGE_SIZE && <nav className="pagination" aria-label="Phân trang công việc"><button type="button" disabled={currentPage === 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Trước</button><span>Trang {currentPage}/{totalPages}</span><button type="button" disabled={currentPage === totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))}>Sau</button></nav>}
          </section>
        </div>
      </section>
      {undoTodo && <div className="undo-toast" role="status"><span>Đã xóa “{undoTodo.title}”.</span><button type="button" onClick={undoDelete}>Hoàn tác</button></div>}
      <TodoModal isOpen={showModal} onClose={() => setShowModal(false)} onSave={addTodo} />
      <TodoDetail key={selectedTodo?.id || "no-selected-todo"} todo={selectedTodo} onClose={() => setSelectedTodo(null)} onUpdate={editTodo} onDelete={deleteTodo} toggleTodo={toggleTodo} />
      <ConfirmDialog isOpen={Boolean(deleteRequest)} title={deleteRequest?.type === "multiple" ? `Xóa ${deleteRequest.count} công việc?` : "Xóa công việc này?"} description={deleteRequest?.type === "multiple" ? "Các công việc đã chọn sẽ bị xóa và không thể hoàn tác bằng thao tác hàng loạt." : `“${deleteRequest?.todo?.title || ""}” sẽ bị xóa. Bạn có thể hoàn tác trong vài giây sau khi xóa.`} confirmLabel={deleteRequest?.type === "multiple" ? "Xóa tất cả" : "Xóa công việc"} onConfirm={confirmDelete} onClose={() => setDeleteRequest(null)} />
    </main>
  );
}

export default Home;
