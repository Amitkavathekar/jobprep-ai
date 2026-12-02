"use client";

import React, { useState } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface AiFeatureConfig {
  id: string;
  name: string;
  icon: string;
  iconBg: string;
  iconBorder: string;
  tagColor: string;
  description: string;
  provider: string;
  model: string;
}

interface ProviderCatalog {
  [providerName: string]: string[];
}

const DEFAULT_PROVIDER_CATALOG: ProviderCatalog = {
  Google: ["Gemini 1.5 Pro", "Gemini 1.5 Flash", "Gemini 2.0 Flash"],
  OpenAI: ["GPT-4o", "GPT-4o-mini", "GPT-4-turbo", "o1-preview"],
  Anthropic: ["Claude 3.5 Sonnet", "Claude 3.5 Haiku", "Claude 3 Opus"],
  Groq: ["Llama 3.3 70B Versatile", "Llama 3.1 8B Instant", "Mixtral 8x7B 32768", "Gemma 2 9B"],
};

const DEFAULT_FEATURES: AiFeatureConfig[] = [
  {
    id: "mock-interview",
    name: "Mock Interview",
    icon: "🎙️",
    iconBg: "rgba(236, 72, 153, 0.15)",
    iconBorder: "rgba(236, 72, 153, 0.35)",
    tagColor: "#f472b6",
    description: "Real-time speech evaluation, audio feedback, and candidate score analysis.",
    provider: "Google",
    model: "Gemini 1.5 Pro",
  },
  {
    id: "ats-scan",
    name: "ATS Scan",
    icon: "🎯",
    iconBg: "rgba(6, 182, 212, 0.15)",
    iconBorder: "rgba(6, 182, 212, 0.35)",
    tagColor: "#38bdf8",
    description: "High-speed resume parsing, keyword extraction, and match scoring engine.",
    provider: "Google",
    model: "Gemini 1.5 Flash",
  },
  {
    id: "resume-analysis",
    name: "Resume Analysis",
    icon: "📄",
    iconBg: "rgba(168, 85, 247, 0.15)",
    iconBorder: "rgba(168, 85, 247, 0.35)",
    tagColor: "#c084fc",
    description: "Deep structured resume feedback, bullet optimization, and formatting suggestions.",
    provider: "OpenAI",
    model: "GPT-4o",
  },
  {
    id: "interview-prep",
    name: "Interview Prep",
    icon: "💡",
    iconBg: "rgba(245, 158, 11, 0.15)",
    iconBorder: "rgba(245, 158, 11, 0.35)",
    tagColor: "#fbbf24",
    description: "Custom role-based interview question generation and technical prep cards.",
    provider: "Anthropic",
    model: "Claude 3.5 Sonnet",
  },
];

export default function AiModelsPage() {
  const [features, setFeatures] = useState<AiFeatureConfig[]>(DEFAULT_FEATURES);
  const [providersCatalog, setProvidersCatalog] = useState<ProviderCatalog>(DEFAULT_PROVIDER_CATALOG);

  // Modal State for Register New AI Model
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [newModelName, setNewModelName] = useState("");
  const [newProvider, setNewProvider] = useState("Groq");
  const [targetFeatureId, setTargetFeatureId] = useState("mock-interview");

  // Toast feedback
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const handleProviderChange = (featureId: string, newProv: string) => {
    const availableModels = providersCatalog[newProv] || [];
    const fallbackModel = availableModels[0] || "Default Model";

    setFeatures((prev) =>
      prev.map((ft) =>
        ft.id === featureId
          ? { ...ft, provider: newProv, model: fallbackModel }
          : ft
      )
    );
    showToast(`Updated router for ${features.find((f) => f.id === featureId)?.name}: ${newProv}`);
  };

  const handleModelChange = (featureId: string, newModel: string) => {
    setFeatures((prev) =>
      prev.map((ft) => (ft.id === featureId ? { ...ft, model: newModel } : ft))
    );
    showToast(`Model updated to ${newModel}`);
  };

  const handleRegisterNewModel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModelName.trim()) return;

    const trimmedModel = newModelName.trim();
    const trimmedProvider = newProvider.trim();

    // Add to provider catalog if not exists
    setProvidersCatalog((prev) => {
      const existingModels = prev[trimmedProvider] || [];
      if (!existingModels.includes(trimmedModel)) {
        return {
          ...prev,
          [trimmedProvider]: [...existingModels, trimmedModel],
        };
      }
      return prev;
    });

    // Optionally assign to target feature
    if (targetFeatureId) {
      setFeatures((prev) =>
        prev.map((ft) =>
          ft.id === targetFeatureId
            ? { ...ft, provider: trimmedProvider, model: trimmedModel }
            : ft
        )
      );
    }

    setIsRegisterModalOpen(false);
    setNewModelName("");
    showToast(`Registered "${trimmedModel}" under ${trimmedProvider} successfully!`);
  };

  return (
    <div
      style={{
        padding: "24px 32px",
        minHeight: "100%",
        background: "#090919",
        color: "#f8fafc",
        display: "flex",
        flexDirection: "column",
        gap: 22,
      }}
    >
      {/* Toast Notification */}
      {toastMsg && (
        <div
          style={{
            position: "fixed",
            top: 24,
            right: 24,
            background: "rgba(16, 185, 129, 0.95)",
            color: "white",
            padding: "10px 18px",
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
            zIndex: 9999,
            boxShadow: "0 8px 32px rgba(0, 0, 0, 0.3)",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span>✅</span>
          <span>{toastMsg}</span>
        </div>
      )}

      {/* TOP MODULE HEADER */}
      <div>
        <h1
          style={{
            margin: 0,
            fontSize: 22,
            fontWeight: 800,
            color: "#ffffff",
            letterSpacing: "-0.01em",
          }}
        >
          JobPrepAI Admin Module
        </h1>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: "#94a3b8" }}>
          Real-time subscription &amp; candidate activity metrics
        </p>
      </div>

      {/* SECTION HEADER ROW */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16,
          marginTop: 4,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 20 }}>🤖</span>
            <h2
              style={{
                margin: 0,
                fontSize: 20,
                fontWeight: 800,
                color: "#ffffff",
                letterSpacing: "-0.01em",
              }}
            >
              AI Tokens &amp; Models Router
            </h2>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#94a3b8" }}>
            Configure and route primary AI models across core application features in real-time.
          </p>
        </div>

        {/* Register New AI Model Button */}
        <button
          onClick={() => setIsRegisterModalOpen(true)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            background: "linear-gradient(135deg, #ec4899 0%, #d946ef 100%)",
            border: "none",
            color: "#ffffff",
            fontSize: 13,
            fontWeight: 700,
            padding: "8px 22px",
            borderRadius: 9999,
            cursor: "pointer",
            boxShadow: "0 4px 18px rgba(236, 72, 153, 0.35)",
            transition: "all 0.2s ease",
          }}
        >
          <span>+</span>
          <span>Register New AI Model</span>
        </button>
      </div>

      {/* 2x2 GRID OF FEATURE ROUTER CARDS */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(460px, 1fr))",
          gap: 20,
          marginTop: 8,
        }}
      >
        {features.map((feature) => {
          const currentModels = providersCatalog[feature.provider] || [feature.model];

          return (
            <div
              key={feature.id}
              style={{
                background: "rgba(16, 16, 38, 0.85)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                borderRadius: 14,
                padding: "24px 26px",
                boxShadow: "0 4px 24px rgba(0, 0, 0, 0.25)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 18,
              }}
            >
              {/* Card Header */}
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 14,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 12,
                        background: feature.iconBg,
                        border: `1px solid ${feature.iconBorder}`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 20,
                      }}
                    >
                      {feature.icon}
                    </div>
                    <div>
                      <h3
                        style={{
                          margin: 0,
                          fontSize: 16,
                          fontWeight: 700,
                          color: "#ffffff",
                        }}
                      >
                        {feature.name}
                      </h3>
                      <span
                        style={{
                          fontFamily: "JetBrains Mono, monospace",
                          fontSize: 11,
                          fontWeight: 600,
                          color: feature.tagColor,
                        }}
                      >
                        ai_feature_type
                      </span>
                    </div>
                  </div>

                  {/* Status Pill */}
                  <div
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background: "rgba(16, 185, 129, 0.12)",
                      border: "1px solid rgba(16, 185, 129, 0.3)",
                      color: "#10b981",
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "3px 10px",
                      borderRadius: 9999,
                    }}
                  >
                    <span>●</span>
                    <span>Active Router</span>
                  </div>
                </div>

                {/* Description */}
                <p
                  style={{
                    margin: 0,
                    fontSize: 13,
                    color: "#94a3b8",
                    lineHeight: 1.5,
                  }}
                >
                  {feature.description}
                </p>
              </div>

              {/* Selector Controls Box */}
              <div
                style={{
                  background: "rgba(8, 8, 24, 0.7)",
                  border: "1px solid rgba(255, 255, 255, 0.05)",
                  borderRadius: 10,
                  padding: "14px 16px",
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 16,
                }}
              >
                {/* Provider Select */}
                <div>
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                      fontFamily: "JetBrains Mono, monospace",
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#94a3b8",
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                      marginBottom: 6,
                    }}
                  >
                    <span>💻</span>
                    <span>PROVIDER:</span>
                  </label>
                  <select
                    value={feature.provider}
                    onChange={(e) => handleProviderChange(feature.id, e.target.value)}
                    style={{
                      width: "100%",
                      background: "#0f0f2b",
                      border: "1px solid rgba(255, 255, 255, 0.12)",
                      borderRadius: 8,
                      color: "white",
                      padding: "8px 12px",
                      fontSize: 13,
                      fontWeight: 600,
                      outline: "none",
                      cursor: "pointer",
                    }}
                  >
                    {Object.keys(providersCatalog).map((prov) => (
                      <option key={prov} value={prov}>
                        {prov}
                      </option>
                    ))}
                  </select>
                </div>

                {/* AI Model Select */}
                <div>
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                      fontFamily: "JetBrains Mono, monospace",
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#94a3b8",
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                      marginBottom: 6,
                    }}
                  >
                    <span>🤖</span>
                    <span>AI MODEL:</span>
                  </label>
                  <select
                    value={feature.model}
                    onChange={(e) => handleModelChange(feature.id, e.target.value)}
                    style={{
                      width: "100%",
                      background: "#0f0f2b",
                      border: "1px solid rgba(255, 255, 255, 0.12)",
                      borderRadius: 8,
                      color: "white",
                      padding: "8px 12px",
                      fontSize: 13,
                      fontWeight: 600,
                      outline: "none",
                      cursor: "pointer",
                    }}
                  >
                    {currentModels.map((mod) => (
                      <option key={mod} value={mod}>
                        {mod}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* REGISTER NEW AI MODEL MODAL */}
      {isRegisterModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.8)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: 20,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 480,
              background: "#0d0d21",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              borderRadius: 14,
              padding: 24,
              boxShadow: "0 10px 40px rgba(0, 0, 0, 0.5)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 18,
              }}
            >
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: "white" }}>
                Register New AI Model
              </h3>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label="Close register AI model modal"
                      onClick={() => setIsRegisterModalOpen(false)}
                      style={{
                        background: "rgba(255, 255, 255, 0.06)",
                        border: "1px solid rgba(255, 255, 255, 0.1)",
                        color: "white",
                        borderRadius: "50%",
                        width: 30,
                        height: 30,
                        cursor: "pointer",
                        fontSize: 14,
                      }}
                    >
                      ✕
                    </button>
                  }
                />
                <TooltipContent side="left" sideOffset={6}>
                  Close
                </TooltipContent>
              </Tooltip>
            </div>

            <form onSubmit={handleRegisterNewModel} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
                  Provider:
                </label>
                <select
                  value={newProvider}
                  onChange={(e) => setNewProvider(e.target.value)}
                  style={{
                    width: "100%",
                    marginTop: 6,
                    padding: "8px 12px",
                    background: "#0f0f2b",
                    border: "1px solid rgba(255, 255, 255, 0.15)",
                    borderRadius: 8,
                    color: "white",
                    fontSize: 13,
                  }}
                >
                  <option value="Groq">Groq (Ultra-Fast Inference)</option>
                  <option value="Google">Google (Gemini)</option>
                  <option value="OpenAI">OpenAI</option>
                  <option value="Anthropic">Anthropic (Claude)</option>
                  <option value="Mistral">Mistral AI</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
                  Model Name / Identifier:
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Llama-3.3-70b-versatile, DeepSeek-R1"
                  value={newModelName}
                  onChange={(e) => setNewModelName(e.target.value)}
                  style={{
                    width: "100%",
                    marginTop: 6,
                    padding: "8px 12px",
                    background: "rgba(255, 255, 255, 0.05)",
                    border: "1px solid rgba(255, 255, 255, 0.15)",
                    borderRadius: 8,
                    color: "white",
                    fontSize: 13,
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
                  Assign Directly To Feature (Optional):
                </label>
                <select
                  value={targetFeatureId}
                  onChange={(e) => setTargetFeatureId(e.target.value)}
                  style={{
                    width: "100%",
                    marginTop: 6,
                    padding: "8px 12px",
                    background: "#0f0f2b",
                    border: "1px solid rgba(255, 255, 255, 0.15)",
                    borderRadius: 8,
                    color: "white",
                    fontSize: 13,
                  }}
                >
                  <option value="">Do not assign now</option>
                  {features.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 12 }}>
                <button
                  type="button"
                  onClick={() => setIsRegisterModalOpen(false)}
                  style={{
                    padding: "7px 16px",
                    background: "rgba(255, 255, 255, 0.05)",
                    border: "1px solid rgba(255, 255, 255, 0.1)",
                    borderRadius: 8,
                    color: "white",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "7px 20px",
                    background: "linear-gradient(135deg, #ec4899 0%, #d946ef 100%)",
                    border: "none",
                    borderRadius: 8,
                    color: "white",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Save Model
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
