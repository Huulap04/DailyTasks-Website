import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Register from "./page/Auth/Register.jsx";
import Welcome from "./page/Welcome/Welcome.jsx";
import Login from "./page/Auth/Login.jsx";
import Home from "./page/Home/Home.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import { useAuth } from "./Context/useAuth";

function App() {
  const { isAuthenticated } = useAuth();

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={isAuthenticated ? <Navigate to="/home" replace /> : <Welcome />}
        />
        <Route
          path="/login"
          element={isAuthenticated ? <Navigate to="/home" replace /> : <Login />}
        />
        <Route
          path="/register"
          element={isAuthenticated ? <Navigate to="/home" replace /> : <Register />}
        />
        <Route
          path="/home"
          element={
            <ProtectedRoute>
              <Home />
            </ProtectedRoute>
          }
        ></Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
