import React, { useState, useMemo } from 'react';
import { AdminUser } from '../../types';
import { PlanData } from './PlanModal';
import { FilterDropdown } from '@/components/common';

interface UserDetailViewProps {
  user: AdminUser;
  plans?: PlanData[];
  onBack: () => void;
  onSuspend: (user: AdminUser) => void;
  onChangePlan: (user: AdminUser, newPlan: string) => void;
  onIssueRefund?: (user: AdminUser, amount: string) => void;
  onResetPassword?: (user: AdminUser) => void;
}

export default function UserDetailView({
  user,
  plans = [],
  onBack,
  onSuspend,
  onChangePlan,
  onIssueRefund = () => {},
  onResetPassword = () => {},
}: UserDetailViewProps) {
  const [selectedPlan, setSelectedPlan] = useState<string>(user.plan || 'Basic');
  const [refundAmount, setRefundAmount] = useState<string>('₹499');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Dynamic plan options
  const planOptions = useMemo(() => {
    const map = new Map<string, string>();
    plans.forEach((p) => {
      const label = p.duration
        ? (p.name.toLowerCase().includes(p.duration.toLowerCase())
            ? p.name
            : `${p.name} (${p.duration})`)
        : p.name;
      map.set(p.name, label);
    });

    if (user.plan && user.plan !== 'None' && !map.has(user.plan)) {
      map.set(user.plan, user.plan);
    }

    if (map.size === 0) {
      map.set('Basic', 'Basic (1 Month)');
      map.set('Plus', 'Plus (3 Months)');
      map.set('Pro', 'Pro (6 Months)');
      map.set('Elite', 'Elite (1 Year)');
    }

    return Array.from(map.entries()).map(([value, label]) => ({
      value,
      label,
    }));
  }, [plans, user.plan]);

  const handlePlanChange = () => {
    setIsSubmitting(true);
    try {
      onChangePlan(user, selectedPlan);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRefund = () => {
    if (!refundAmount.trim()) return;
    setIsSubmitting(true);
    try {
      onIssueRefund(user, refundAmount);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setIsSubmitting(true);
    try {
      onResetPassword(user);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleSuspend = () => {
    setIsSubmitting(true);
    try {
      onSuspend(user);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Top Navigation & Back Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <button
          onClick={onBack}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 16px',
            fontSize: 13,
            fontWeight: 600,
            background: 'rgba(255, 255, 255, 0.06)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: 8,
            color: 'white',
            cursor: 'pointer',
          }}
        >
          ← Back to Candidates Directory
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 12, color: '#94a3b8' }}>Account Status:</span>
          <span
            style={{
              padding: '3px 10px',
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 700,
              background:
                user.status === 'Active'
                  ? 'rgba(16, 185, 129, 0.15)'
                  : user.status === 'Suspended'
                  ? 'rgba(239, 68, 68, 0.15)'
                  : 'rgba(234, 179, 8, 0.15)',
              color:
                user.status === 'Active'
                  ? '#34d399'
                  : user.status === 'Suspended'
                  ? '#f87171'
                  : '#facc15',
              border: `1px solid ${
                user.status === 'Active'
                  ? 'rgba(16, 185, 129, 0.3)'
                  : user.status === 'Suspended'
                  ? 'rgba(239, 68, 68, 0.3)'
                  : 'rgba(234, 179, 8, 0.3)'
              }`,
            }}
          >
            {user.status}
          </span>
        </div>
      </div>

      {/* Candidate Overview Card */}
      <div
        className="glass-card"
        style={{
          padding: 24,
          background: 'rgba(255, 255, 255, 0.03)',
          borderRadius: 12,
          border: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 16,
            marginBottom: 20,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: 'white' }}>
                {user.name}
              </h2>
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: 4,
                  fontSize: 11,
                  fontWeight: 600,
                  background: 'rgba(236, 72, 153, 0.15)',
                  color: '#f472b6',
                }}
              >
                {user.plan}
              </span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: '#94a3b8' }}>
              {user.email} &bull; Candidate ID: <code style={{ color: '#38bdf8' }}>{user.id}</code>
            </p>
          </div>
        </div>

        {/* Quick Metrics Bar */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 14,
            marginTop: 12,
          }}
        >
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              padding: 14,
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>
              Active Plan
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#ec4899', marginTop: 4 }}>
              {user.plan}
            </div>
            <div style={{ fontSize: 11, color: '#fde047', marginTop: 2, fontFamily: 'monospace' }}>
              Exp: {user.planExpiry || 'N/A'}
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              padding: 14,
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>
              Total Spent
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'white', marginTop: 4 }}>
              {user.spent || '₹0'}
            </div>
            <div style={{ fontSize: 11, color: '#34d399', marginTop: 2 }}>
              Verified via gateway
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              padding: 14,
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>
              AI Mock Interviews
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'white', marginTop: 4 }}>
              {user.mockCount ?? 0}
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
              Completed sessions
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              padding: 14,
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>
              ATS Resume Scans
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'white', marginTop: 4 }}>
              {user.atsCount ?? 0}
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
              Diagnostics run
            </div>
          </div>
        </div>
      </div>

      {/* Two Column Layout: Profile Information & Administrative Actions */}
      <div
        className="grid grid-cols-1 gap-5 lg:grid-cols-2"
      >
        {/* Profile Information */}
        <div
          className="glass-card"
          style={{
            padding: 22,
            background: 'rgba(255, 255, 255, 0.03)',
            borderRadius: 12,
            border: '1px solid rgba(255, 255, 255, 0.08)',
          }}
        >
          <h3 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 700, color: 'white' }}>
            Candidate Profile Information
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Full Name:</span>
              <span style={{ color: 'white', fontWeight: 600 }}>{user.name}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Email Address:</span>
              <span style={{ color: '#38bdf8', fontFamily: 'monospace', wordBreak: 'break-all' }}>{user.email}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Phone Number:</span>
              <span style={{ color: 'white' }}>{user.phone || 'N/A'}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Location:</span>
              <span style={{ color: 'white' }}>{user.location || 'N/A'}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Joined Date:</span>
              <span style={{ color: 'white' }}>{user.joined}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Current Subscription:</span>
              <span style={{ color: '#ec4899', fontWeight: 600 }}>{user.plan}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', paddingTop: 4 }}>
              <span style={{ color: '#94a3b8' }}>Subscription Expiry:</span>
              <span style={{ color: '#fde047', fontFamily: 'monospace' }}>{user.planExpiry || 'N/A'}</span>
            </div>
          </div>
        </div>

        {/* Administrative Action Center */}
        <div
          className="glass-card"
          style={{
            padding: 22,
            background: 'rgba(255, 255, 255, 0.03)',
            borderRadius: 12,
            border: '1px solid rgba(255, 255, 255, 0.08)',
          }}
        >
          <h3 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 700, color: 'white' }}>
            Administrative Operations &amp; Actions
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* 1. Change Plan */}
            <div style={{ background: 'rgba(255,255,255,0.02)', padding: 14, borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8', display: 'block', marginBottom: 8 }}>
                Modify Membership Subscription Tier:
              </label>
              <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <FilterDropdown
                    fullWidth
                    aria-label="Modify Membership Subscription Tier"
                    value={selectedPlan}
                    onChange={setSelectedPlan}
                    options={[
                      { label: 'None (Cancel / Inactive)', value: 'None' },
                      ...planOptions,
                    ]}
                    triggerStyle={{
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: 'white',
                      padding: '8px 12px',
                      borderRadius: 6,
                      fontSize: 13,
                    }}
                  />
                </div>
                <button
                  disabled={isSubmitting}
                  onClick={handlePlanChange}
                  style={{
                    padding: '8px 16px',
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 6,
                    background: '#ec4899',
                    color: 'white',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  Update Plan
                </button>
              </div>
            </div>

            {/* 2. Suspend / Reactivate */}
            <div style={{ background: 'rgba(255,255,255,0.02)', padding: 14, borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8', display: 'block', marginBottom: 8 }}>
                Account Access &amp; Security Status:
              </label>
              <button
                disabled={isSubmitting}
                onClick={handleToggleSuspend}
                style={{
                  width: '100%',
                  padding: '10px 16px',
                  fontSize: 13,
                  fontWeight: 600,
                  borderRadius: 6,
                  background:
                    user.status === 'Suspended'
                      ? 'rgba(16, 185, 129, 0.2)'
                      : 'rgba(239, 68, 68, 0.2)',
                  border: `1px solid ${
                    user.status === 'Suspended'
                      ? 'rgba(16, 185, 129, 0.4)'
                      : 'rgba(239, 68, 68, 0.4)'
                  }`,
                  color: user.status === 'Suspended' ? '#34d399' : '#f87171',
                  cursor: 'pointer',
                }}
              >
                {user.status === 'Suspended'
                  ? '✓ Reactivate Candidate Account'
                  : '⚠ Suspend Candidate Account'}
              </button>
            </div>

            {/* 3. Issue Refund */}
            <div style={{ background: 'rgba(255,255,255,0.02)', padding: 14, borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8', display: 'block', marginBottom: 8 }}>
                Issue Payment Refund:
              </label>
              <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  placeholder="e.g. ₹499"
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  style={{
                    flex: 1,
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.15)',
                    color: 'white',
                    padding: '8px 12px',
                    borderRadius: 6,
                    fontSize: 13,
                  }}
                />
                <button
                  disabled={isSubmitting}
                  onClick={handleRefund}
                  style={{
                    padding: '8px 16px',
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 6,
                    background: 'rgba(234, 179, 8, 0.2)',
                    border: '1px solid rgba(234, 179, 8, 0.4)',
                    color: '#facc15',
                    cursor: 'pointer',
                  }}
                >
                  Issue Refund
                </button>
              </div>
            </div>

            {/* 4. Reset Password */}
            <div style={{ background: 'rgba(255,255,255,0.02)', padding: 14, borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8', display: 'block', marginBottom: 8 }}>
                Candidate Authentication Reset:
              </label>
              <button
                disabled={isSubmitting}
                onClick={handleReset}
                style={{
                  width: '100%',
                  padding: '10px 16px',
                  fontSize: 13,
                  fontWeight: 600,
                  borderRadius: 6,
                  background: 'rgba(56, 189, 248, 0.15)',
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  color: '#38bdf8',
                  cursor: 'pointer',
                }}
              >
                ✉ Send Password Reset Verification Link / OTP
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
