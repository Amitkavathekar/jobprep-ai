"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { FilterDropdown } from "@/components/common";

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
    toast.info(`Updated router for ${features.find((f) => f.id === featureId)?.name}: ${newProv}`);
  };

  const handleModelChange = (featureId: string, newModel: string) => {
    setFeatures((prev) =>
      prev.map((ft) => (ft.id === featureId ? { ...ft, model: newModel } : ft))
    );
    toast.success(`Model updated to ${newModel}`);
  };

  const handleRegisterNewModel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModelName.trim()) {
      toast.warning("Please enter a model name.");
      return;
    }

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
    toast.success(`Registered "${trimmedModel}" under ${trimmedProvider} successfully!`);
  };

  return (
    <div
      className="mx-auto flex min-h-full w-full max-w-7xl flex-col gap-[22px] bg-[#090919] p-4 text-[#f8fafc] sm:p-6 lg:p-8 2xl:max-w-screen-2xl"
    >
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
          
          
        </div>

       
      </div>

      {/* 2x2 GRID OF FEATURE ROUTER CARDS */}
      <div
        className="mt-2 grid grid-cols-1 gap-5 lg:grid-cols-2"
      >
        {features.map((feature) => {
          const currentModels = providersCatalog[feature.provider] || [feature.model];

          return (
            <div
              key={feature.id}
              className="flex min-w-0 flex-col justify-between gap-[18px] rounded-[14px] border border-white/[0.08] bg-[rgba(16,16,38,0.85)] p-4 shadow-[0_4px_24px_rgba(0,0,0,0.25)] sm:px-[26px] sm:py-6"
            >
              {/* Card Header */}
              <div>
                <div
                  className="mb-3.5 flex flex-wrap items-center justify-between gap-2"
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
                className="grid grid-cols-1 gap-4 rounded-[10px] border border-white/[0.05] bg-[rgba(8,8,24,0.7)] p-3.5 sm:grid-cols-2 sm:px-4"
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
                  <FilterDropdown
                    fullWidth
                    aria-label={`${feature.name} provider`}
                    value={feature.provider}
                    onChange={(val) => handleProviderChange(feature.id, val)}
                    options={Object.keys(providersCatalog)}
                    triggerStyle={{
                      background: "#0f0f2b",
                      border: "1px solid rgba(255, 255, 255, 0.12)",
                      borderRadius: 8,
                      color: "white",
                      padding: "8px 12px",
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  />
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
                  <FilterDropdown
                    fullWidth
                    aria-label={`${feature.name} AI model`}
                    value={feature.model}
                    onChange={(val) => handleModelChange(feature.id, val)}
                    options={currentModels}
                    triggerStyle={{
                      background: "#0f0f2b",
                      border: "1px solid rgba(255, 255, 255, 0.12)",
                      borderRadius: 8,
                      color: "white",
                      padding: "8px 12px",
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  />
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
                <div style={{ marginTop: 6 }}>
                  <FilterDropdown
                    fullWidth
                    aria-label="New model provider"
                    value={newProvider}
                    onChange={setNewProvider}
                    options={[
                      { label: "Groq (Ultra-Fast Inference)", value: "Groq" },
                      { label: "Google (Gemini)", value: "Google" },
                      { label: "OpenAI", value: "OpenAI" },
                      { label: "Anthropic (Claude)", value: "Anthropic" },
                      { label: "Mistral AI", value: "Mistral" },
                    ]}
                    triggerStyle={{
                      padding: "8px 12px",
                      background: "#0f0f2b",
                      border: "1px solid rgba(255, 255, 255, 0.15)",
                      borderRadius: 8,
                      color: "white",
                      fontSize: 13,
                    }}
                  />
                </div>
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
                <div style={{ marginTop: 6 }}>
                  <FilterDropdown
                    fullWidth
                    aria-label="Assign directly to feature"
                    value={targetFeatureId}
                    onChange={setTargetFeatureId}
                    options={[
                      { label: "Do not assign now", value: "" },
                      ...features.map((f) => ({ label: f.name, value: f.id })),
                    ]}
                    triggerStyle={{
                      padding: "8px 12px",
                      background: "#0f0f2b",
                      border: "1px solid rgba(255, 255, 255, 0.15)",
                      borderRadius: 8,
                      color: "white",
                      fontSize: 13,
                    }}
                  />
                </div>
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
