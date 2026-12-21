const { pool } = require("../db/db");
const { sendError } = require("../utils/http");

// ===== GET TODOS =====
const getTodos = async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await pool.query(
      `SELECT id, title, note, reminder,priority,category, completed, created_at
   FROM todos
   WHERE "userId" = $1
   ORDER BY created_at DESC`,
      [userId],
    );

    return res.json(result.rows);
  } catch (err) {
    return sendError(res, 500, "INTERNAL_ERROR", "Không thể tải danh sách công việc.");
  }
};

// ===== ADD TODO =====
const addTodo = async (req, res) => {
  try {
    const { title, note, reminder, priority, category, clientId } = req.body;
    const userId = req.user.id;

    const result = await pool.query(
      `INSERT INTO todos (title, note, reminder, priority, category, completed, "userId", client_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT ("userId", client_id) WHERE client_id IS NOT NULL
       DO UPDATE SET client_id = EXCLUDED.client_id
       RETURNING *`,
      [title, note, reminder, priority, category, false, userId, clientId || null],
    );

    return res.status(201).json({
      message: "Todo added",
      todo: result.rows[0],
    });
  } catch (err) {
    return sendError(res, 500, "INTERNAL_ERROR", "Không thể thêm công việc.");
  }
};

// ===== TOGGLE TODO =====
const updateTodo = async (req, res) => {
  try {
    const { completed } = req.body;
    const userId = req.user.id;
    const todoId = req.params.id;

    const result = await pool.query(
      `UPDATE todos
       SET completed = $1
       WHERE id = $2 AND "userId" = $3`,
      [completed, todoId, userId],
    );

    if (result.rowCount === 0) {
      return sendError(res, 404, "TODO_NOT_FOUND", "Không tìm thấy công việc.");
    }

    return res.json({
      message: "Todo updated",
    });
  } catch (err) {
    return sendError(res, 500, "INTERNAL_ERROR", "Không thể cập nhật công việc.");
  }
};

// ===== DELETE TODO =====
const deleteTodo = async (req, res) => {
  try {
    const userId = req.user.id;
    const todoId = req.params.id;

    const result = await pool.query(
      `DELETE FROM todos
       WHERE id = $1 AND "userId" = $2`,
      [todoId, userId],
    );

    if (result.rowCount === 0) {
      return sendError(res, 404, "TODO_NOT_FOUND", "Không tìm thấy công việc.");
    }

    return res.json({
      message: "Todo deleted",
    });
  } catch (err) {
    return sendError(res, 500, "INTERNAL_ERROR", "Không thể xóa công việc.");
  }
};
const editTodo = async (req, res) => {
  try {
    const { title, note, reminder, priority, category } = req.body;
    const userId = req.user.id;
    const todoId = req.params.id;

    const result = await pool.query(
      `UPDATE todos
       SET title = $1,
           note = $2,
           reminder = $3,
           priority = $4,
           category = $5
       WHERE id = $6 AND "userId" = $7
       RETURNING *`,
      [title, note || null, reminder || null, priority, category, todoId, userId]
    );

    if (result.rowCount === 0) {
      return sendError(res, 404, "TODO_NOT_FOUND", "Không tìm thấy công việc.");
    }

    return res.json({ message: "Todo edited", todo: result.rows[0] });
  } catch (err) {
    return sendError(res, 500, "INTERNAL_ERROR", "Không thể sửa công việc.");
  }
};

module.exports = {
  getTodos,
  addTodo,
  updateTodo,
  deleteTodo,
  editTodo
};
