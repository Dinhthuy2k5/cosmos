const root = document.getElementById("root");
let appMounted = false;
let loadingFile = "đang khởi tạo";
let startupRuntimeError = "";

function showStartupError(message) {
  if (appMounted) return;
  console.error("Không khởi tạo được frontend Assignment 8:", message);
  root.innerHTML = `<main class="login-shell"><section class="login-card"><p class="eyebrow">Assignment 8 · RBAC</p><h1>Không tải được ứng dụng</h1><p class="error-box" role="alert"></p><p class="login-copy muted">Mở DevTools bằng F12 → Console để xem chi tiết, sau đó tải lại trang.</p></section></main>`;
  root.querySelector('[role="alert"]').textContent = String(message);
}

window.addEventListener("error", (event) => {
  if (event.target instanceof HTMLScriptElement && event.target.src) {
    showStartupError(`Không tải được thư viện: ${event.target.src}`);
    return;
  }
  if (event.message) {
    startupRuntimeError = `${event.message} khi chạy ${loadingFile} (${event.filename || "script"}:${event.lineno || 0})`;
    showStartupError(startupRuntimeError);
  }
}, true);

(async function loadRbacFrontend() {
  const files = [
    "./src/api.js",
    "./src/components/auth/LoginPage.jsx",
    "./src/components/Layout.jsx",
    "./src/components/users/UsersPage.jsx",
    "./src/components/roles/RolesPage.jsx",
    "./src/App.jsx",
  ];
  try {
    if (!window.React || !window.ReactDOM || !window.Babel || !window.axios) {
      throw new Error("Thiếu React, ReactDOM, Babel hoặc Axios. Kiểm tra kết nối Internet/CDN rồi tải lại trang.");
    }

    for (const file of files) {
      loadingFile = file;
      const response = await fetch(file);
      if (!response.ok) throw new Error(`Không tải được ${file} (HTTP ${response.status}).`);
      const source = await response.text();
      if (/^\s*(?:import|export)\s/m.test(source)) {
        throw new Error(`${file} có import/export ES module nhưng loader đang dùng script thường. Kiểm tra đúng thư mục frontend đang được server phục vụ.`);
      }
      // Frontend nạp React dạng global qua CDN, không có bundler để hỗ trợ
      // automatic JSX runtime (có thể sinh require("react/jsx-runtime")).
      const compiled = Babel.transform(source, {
        presets: [["react", { runtime: "classic" }]],
        sourceType: "script",
      }).code;
      if (/^\s*(?:import|export)\s/m.test(compiled)) {
        throw new Error(`Babel vẫn tạo cú pháp import/export trong ${file}.`);
      }
      const script = document.createElement("script");
      script.textContent = compiled;
      script.dataset.sourceFile = file;
      document.body.appendChild(script);
      script.remove();
      if (startupRuntimeError) throw new Error(startupRuntimeError);
    }
    loadingFile = "hoàn tất";
    appMounted = true;
  } catch (error) {
    showStartupError(error?.stack || error?.message || error);
  }
})();
