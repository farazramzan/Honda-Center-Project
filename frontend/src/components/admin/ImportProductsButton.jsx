// components/ImportProductsButton.jsx
import axios from "axios";
import React, { useRef, useState } from "react";

const API = import.meta.env.VITE_API_URL || "http://localhost:8081";

const ImportProductsButton = ({ onImported }) => {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null); // { ok, message, errors }

  const handleFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = ""; // allows picking the same file again
    if (!file) return;

    const form = new FormData();
    form.append("file", file);

    setUploading(true);
    setResult(null);
    try {
      const { data } = await axios.post(`${API}/ProductsImport/import`, form);
      setResult({ ok: true, message: data.message });
      onImported?.();
    } catch (err) {
      setResult({
        ok: false,
        message: err.response?.data?.message || "Import failed.",
        errors: err.response?.data?.errors,
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleFile}
        className="hidden"
      />
      <button
        type="button"
        onClick={() => inputRef.current.click()}
        disabled={uploading}
        className="border border-gray-300 hover:bg-gray-50 text-gray-700 px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50">
        {uploading ? "Importing…" : "Import Excel"}
      </button>

      {result && (
        <div
          className={`text-xs text-right ${result.ok ? "text-green-600" : "text-red-600"}`}>
          <p>{result.message}</p>
          {result.errors?.map((msg) => (
            <p key={msg}>{msg}</p>
          ))}
        </div>
      )}
    </div>
  );
};

export default ImportProductsButton;
