import React from 'react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  action?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export default function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  action,
  className = '',
  style,
}: EmptyStateProps) {
  return (
    <div
      className={`glass-card ${className}`}
      style={{
        padding: '40px 20px',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        ...style,
      }}
    >
      {icon && (
        <div
          style={{
            fontSize: 36,
            marginBottom: 8,
            color: '#94a3b8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {icon}
        </div>
      )}
      <div
        style={{
          color: 'white',
          fontWeight: 700,
          fontSize: 15,
        }}
      >
        {title}
      </div>
      {description && (
        <div
          style={{
            color: '#94a3b8',
            fontSize: 12,
            marginTop: 4,
            maxWidth: 380,
            lineHeight: 1.5,
          }}
        >
          {description}
        </div>
      )}
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          style={{
            marginTop: 16,
            padding: '8px 16px',
            fontSize: 12,
            fontWeight: 600,
            background: 'rgba(236, 72, 153, 0.15)',
            border: '1px solid rgba(236, 72, 153, 0.3)',
            borderRadius: 8,
            color: '#f472b6',
            cursor: 'pointer',
          }}
        >
          {actionLabel}
        </button>
      )}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}
