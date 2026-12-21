import { useEffect, useState } from "react";

function InstallPwaButton() {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const handleInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const handleInstalled = () => {
      setInstallPrompt(null);
      setMessage("Daily Tasks đã được cài đặt.");
    };

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const installApp = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === "accepted") {
        setMessage("Đang cài đặt Daily Tasks...");
      }
    } catch (error) {
      setMessage("Không thể mở lời nhắc cài đặt. Hãy dùng menu trình duyệt.");
      console.error("Could not prompt to install the PWA:", error);
    }
  };

  if (message) return <span className="pwa-install-message" role="status">{message}</span>;
  if (!installPrompt) {
    return (
      <span className="pwa-install-message">
        Dùng menu trình duyệt và chọn “Cài đặt ứng dụng” để thêm vào thiết bị.
      </span>
    );
  }

  return (
    <button type="button" onClick={installApp}>
      <i className="fa-solid fa-download" /> Cài đặt ứng dụng
    </button>
  );
}

export default InstallPwaButton;
