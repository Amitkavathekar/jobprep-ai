import React, { useState, useMemo, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { AccountDeletionRequestItem } from '@/types';
import { AdminUser } from '../../types';
import { PlanData } from './PlanModal';
import { fetchPlansApi } from '@/services/planService';
import EmptyState from './EmptyState';
import UserDetailView from './UserDetailView';
import {
  FilterDropdown,
  Pagination,
  SearchInput,
  StatusBadge,
} from '@/components/common';

interface UserDirectoryProps {
  users: AdminUser[];
  plans?: PlanData[];
  deletionRequests?: AccountDeletionRequestItem[];
  onDeletionUpdated?: () => void | Promise<void>;
  onSuspendUser: (user: AdminUser) => void;
  onIssueRefund?: (user: AdminUser, amount: string) => void;
  onResetPassword?: (user: AdminUser) => void;
}

export default function UserDirectory({
  users,
  plans,
  deletionRequests,
  onDeletionUpdated,
  onSuspendUser,
  onIssueRefund = () => { },
  onResetPassword = () => { },
}: UserDirectoryProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlPlan = searchParams.get('plan');
  const urlFilter = searchParams.get('filter');
  const urlStatus = searchParams.get('status');

  const [availablePlans, setAvailablePlans] = useState<PlanData[]>(plans || []);

  // Directory Filters & Navigation State
  const [searchQuery, setSearchQuery] = useState('');
  const [planFilter, setPlanFilter] = useState(() => {
    if (urlPlan) return urlPlan;
    if (urlFilter === 'active') return '__active__';
    if (urlFilter === 'non-plan') return '__non_plan__';
    return 'All';
  });
  const [statusFilter, setStatusFilter] = useState(() => urlStatus || 'All');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedUserDetail, setSelectedUserDetail] = useState<AdminUser | null>(null);

  useEffect(() => {
    if (!selectedUserDetail) return;
    const latest = users.find((u) => u.id === selectedUserDetail.id);
    if (latest && latest !== selectedUserDetail) {
      setSelectedUserDetail(latest);
    }
  }, [users, selectedUserDetail]);

  const pageSize = 5;

  // Load plans from database if not passed or when updated
  useEffect(() => {
    if (plans && plans.length > 0) {
      setAvailablePlans(plans);
    } else {
      fetchPlansApi().then((data) => {
        if (data && data.length > 0) {
          setAvailablePlans(data);
        }
      });
    }
  }, [plans]);

  // Synchronize URL query parameters when navigating from dashboard KPI cards, plan cards, or notifications
  useEffect(() => {
    if (urlPlan) {
      setPlanFilter(urlPlan);
      setCurrentPage(1);
    } else if (urlFilter === 'active') {
      setPlanFilter('__active__');
      setCurrentPage(1);
    } else if (urlFilter === 'non-plan') {
      setPlanFilter('__non_plan__');
      setCurrentPage(1);
    }
    if (urlStatus) {
      setStatusFilter(urlStatus);
      setSelectedUserDetail(null);
      setCurrentPage(1);
    }
  }, [urlPlan, urlFilter, urlStatus]);

  // Dynamic plan options populated from database and active candidate records
  const planOptions = useMemo(() => {
    const map = new Map<string, string>(); // planName -> displayName

    // 1. Add all plans defined in database
    availablePlans.forEach((p) => {
      const label = p.duration
        ? (p.name.toLowerCase().includes(p.duration.toLowerCase())
          ? p.name
          : `${p.name} (${p.duration})`)
        : p.name;
      map.set(p.name, label);
    });

    // 2. Add any active plans present on registered candidates (e.g. custom or legacy)
    users.forEach((u) => {
      if (u.plan && u.plan !== 'None' && !map.has(u.plan)) {
        map.set(u.plan, u.plan);
      }
    });

    // 3. Fallbacks if no plans loaded yet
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
  }, [availablePlans, users]);

  // Multi-field search & filtering with dynamic plan matching
  const filteredUsers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const filterNorm = planFilter.trim().toLowerCase();

    return users.filter((usr) => {
      // 1. Candidate search query matching
      const matchesSearch =
        !q ||
        usr.name.toLowerCase().includes(q) ||
        usr.email.toLowerCase().includes(q) ||
        usr.id.toLowerCase().includes(q);

      // 2. Status matching
      const matchesStatus = statusFilter === 'All' || usr.status === statusFilter;

      // 3. Plan matching
      let matchesPlan = true;
      if (planFilter === '__active__') {
        const userPlanNorm = (usr.plan || 'None').trim().toLowerCase();
        matchesPlan = userPlanNorm !== 'none' && usr.status === 'Active';
      } else if (planFilter === '__non_plan__') {
        const userPlanNorm = (usr.plan || 'None').trim().toLowerCase();
        matchesPlan = userPlanNorm === 'none' || usr.status === 'Expired';
      } else if (planFilter !== 'All') {
        const userPlan = (usr.plan || 'None').trim();
        const userPlanNorm = userPlan.toLowerCase();

        if (userPlanNorm === 'none') {
          matchesPlan = false;
        } else if (userPlanNorm === filterNorm) {
          // Direct exact match (e.g. "rohan" === "rohan", "Plus" === "plus")
          matchesPlan = true;
        } else {
          // Check if filter corresponds to a duration (e.g. "1 Month", "3 Months", "6 Months", "1 Year")
          const matchedByDuration = availablePlans.filter(
            (p) =>
              p.duration.toLowerCase() === filterNorm ||
              `${p.months} month`.toLowerCase() === filterNorm ||
              `${p.months} months`.toLowerCase() === filterNorm
          );
          if (matchedByDuration.some((p) => p.name.toLowerCase() === userPlanNorm)) {
            matchesPlan = true;
          } else if (
            filterNorm.includes(userPlanNorm) ||
            userPlanNorm.includes(filterNorm)
          ) {
            // Label contains match
            matchesPlan = true;
          } else {
            matchesPlan = false;
          }
        }
      }

      return matchesSearch && matchesPlan && matchesStatus;
    });
  }, [users, searchQuery, planFilter, statusFilter, availablePlans]);

  // Pagination calculation
  const totalPages = Math.ceil(filteredUsers.length / pageSize) || 1;
  const paginatedUsers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, currentPage, pageSize]);

  const resetFilters = () => {
    setSearchQuery('');
    setPlanFilter('All');
    setStatusFilter('All');
    setCurrentPage(1);
    if (urlPlan || urlFilter) {
      router.replace('/users');
    }
  };

  // If a candidate is selected, display their full Detail View
  if (selectedUserDetail) {
    return (
      <UserDetailView
        user={selectedUserDetail}
        deletionRequests={deletionRequests}
        onDeletionUpdated={onDeletionUpdated}
        onBack={() => setSelectedUserDetail(null)}
        onSuspend={onSuspendUser}
        onIssueRefund={onIssueRefund}
        onResetPassword={onResetPassword}
      />
    );
  }

  const hasActiveFilters = Boolean(searchQuery || planFilter !== 'All' || statusFilter !== 'All');

  return (
    <div>
      {/* Filter and Search Bar */}
      <div
        className="glass-card"
        style={{
          background: 'rgba(255, 255, 255, 0.02)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 14,
          padding: '14px 18px',
          marginBottom: 20,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div className="flex w-full min-w-0 flex-1 flex-wrap items-center gap-3">
          <div className="w-full min-w-0 sm:flex-1 sm:max-w-[320px]">
            <SearchInput
              placeholder="Search name, email, or ID..."
              value={searchQuery}
              onChange={(val) => {
                setSearchQuery(val);
                setCurrentPage(1);
              }}
            />
          </div>

          <FilterDropdown
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(nextVal) => {
              setStatusFilter(nextVal);
              setCurrentPage(1);
            }}
            options={[
              { label: 'All Statuses', value: 'All' },
              { label: 'Active', value: 'Active' },
              { label: 'Pending Deletion', value: 'DELETION_PENDING' },
              { label: 'Deactivated', value: 'Deactivated' },
              { label: 'Deleted', value: 'Deleted' },
              { label: 'Suspended', value: 'Suspended' },
              { label: 'Expired', value: 'Expired' },
            ]}
          />

          <FilterDropdown
            aria-label="Filter by plan"
            value={
              planOptions.some((o) => o.value.toLowerCase() === planFilter.toLowerCase())
                ? (planOptions.find((o) => o.value.toLowerCase() === planFilter.toLowerCase())?.value ?? planFilter)
                : planFilter
            }
            onChange={(nextVal) => {
              setPlanFilter(nextVal);
              setCurrentPage(1);
              if (nextVal === 'All' && (urlPlan || urlFilter)) {
                router.replace('/users');
              }
            }}
            options={[
              { label: 'All Plans', value: 'All' },
              { label: 'Active Plan Members', value: '__active__' },
              { label: 'Non-Plan (Free & Expired)', value: '__non_plan__' },
              ...planOptions,
            ]}
          />

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              style={{
                fontSize: 12,
                background: 'rgba(236, 72, 153, 0.12)',
                border: '1px solid rgba(236, 72, 153, 0.28)',
                color: '#f472b6',
                padding: '6px 12px',
                borderRadius: 8,
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Reset
            </button>
          )}
        </div>

        <div style={{ fontSize: 12, color: '#94a3b8', fontFamily: 'JetBrains Mono' }}>
          Showing {filteredUsers.length} of {users.length} candidates
        </div>
      </div>

      {/* Candidates Table Card */}
      <div
        className="glass-card"
        style={{
          background: 'rgba(13, 13, 35, 0.75)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: 16,
          overflow: 'hidden',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              textAlign: 'left',
              fontSize: 13,
            }}
          >
            <thead>
              <tr
                style={{
                  borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
                  background: 'rgba(255, 255, 255, 0.03)',
                  color: '#94a3b8',
                  fontSize: 11,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                <th style={{ padding: '14px 18px' }}>Candidate</th>
                <th style={{ padding: '14px 18px' }}>Active Plan</th>
                <th style={{ padding: '14px 18px' }}>Plan Expiry</th>
                <th style={{ padding: '14px 18px' }}>Status</th>
                <th style={{ padding: '14px 18px' }}>Joined Date</th>
                <th style={{ padding: '14px 18px' }}>Total Spent</th>
                <th style={{ padding: '14px 18px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: 32 }}>
                    <EmptyState
                      icon="🔍"
                      title="No Candidates Found"
                      description="No candidates match your current search query or active filter criteria."
                      actionLabel="Reset Search & Filters"
                      onAction={resetFilters}
                    />
                  </td>
                </tr>
              ) : (
                paginatedUsers.map((usr) => {
                  const hasPaidPlan = Boolean(usr.plan && usr.plan.trim().toLowerCase() !== 'none');
                  const expiryStr = usr.planExpiry || 'N/A';
                  const parsedExpiry =
                    expiryStr !== 'N/A' ? new Date(expiryStr) : null;
                  const isPlanExpired =
                    usr.status === 'Expired' ||
                    Boolean(
                      parsedExpiry &&
                        !Number.isNaN(parsedExpiry.getTime()) &&
                        parsedExpiry < new Date()
                    );

                  return (
                    <tr
                      key={usr.id}
                      className="transition-colors hover:bg-white/[0.02]"
                      style={{
                        borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                      }}
                    >
                      {/* Candidate */}
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ fontWeight: 700, color: 'white', fontSize: 13 }}>
                          {usr.name}
                        </div>
                        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                          {usr.email}
                        </div>
                      </td>

                      {/* Active Plan */}
                      <td style={{ padding: '14px 18px' }}>
                        {hasPaidPlan ? (
                          <span
                            style={{
                              fontFamily: 'JetBrains Mono',
                              fontWeight: 700,
                              color: 'white',
                              background: 'rgba(236, 72, 153, 0.15)',
                              border: '1px solid rgba(236, 72, 153, 0.35)',
                              padding: '4px 10px',
                              borderRadius: 6,
                              fontSize: 12,
                              letterSpacing: '0.03em',
                              display: 'inline-block',
                            }}
                          >
                            {usr.plan}
                          </span>
                        ) : (
                          <span
                            style={{
                              fontSize: 11,
                              background: 'rgba(255, 255, 255, 0.06)',
                              border: '1px solid rgba(255, 255, 255, 0.12)',
                              padding: '3px 9px',
                              borderRadius: 4,
                              color: '#94a3b8',
                              display: 'inline-block',
                            }}
                          >
                            None
                          </span>
                        )}
                      </td>

                      {/* Plan Expiry */}
                      <td
                        style={{
                          padding: '14px 18px',
                          color:
                            expiryStr === 'N/A'
                              ? '#64748b'
                              : isPlanExpired
                                ? '#f87171'
                                : '#cbd5e1',
                          fontFamily: 'JetBrains Mono',
                          fontSize: 12,
                        }}
                      >
                        {expiryStr}
                      </td>

                      {/* Status */}
                      <td style={{ padding: '14px 18px' }}>
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                            alignItems: 'flex-start',
                          }}
                        >
                          <StatusBadge
                            status={usr.status}
                            variant={
                              usr.status === 'DELETION_PENDING'
                                ? 'warning'
                                : usr.status === 'Deactivated'
                                  ? 'neutral'
                                  : undefined
                            }
                            label={
                              usr.status === 'DELETION_PENDING'
                                ? 'Pending Deletion'
                                : usr.status
                            }
                            dot
                            style={{ fontSize: 11, padding: '4px 10px' }}
                          />
                          {usr.status === 'DELETION_PENDING' && usr.scheduledDeletionAt && (
                            <span style={{ fontSize: 10, color: '#fbbf24', fontWeight: 600 }}>
                              Deletes {new Date(usr.scheduledDeletionAt).toLocaleDateString()}
                            </span>
                          )}
                          {usr.deletionStatus === 'Pending' && usr.status !== 'DELETION_PENDING' && (
                            <span style={{ fontSize: 10, color: '#fbbf24', fontWeight: 600 }}>
                              Deletion Pending
                            </span>
                          )}
                          {usr.status === 'Deleted' && usr.retentionUntil && (
                            <span style={{ fontSize: 10, color: '#94a3b8' }}>
                              Retained until {usr.retentionUntil}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Joined Date */}
                      <td
                        style={{
                          padding: '14px 18px',
                          color: '#cbd5e1',
                          fontFamily: 'JetBrains Mono',
                          fontSize: 12,
                        }}
                      >
                        {usr.joined}
                      </td>

                      {/* Total Spent */}
                      <td
                        style={{
                          padding: '14px 18px',
                          fontWeight: 700,
                          color: '#f472b6',
                          fontFamily: 'JetBrains Mono',
                          fontSize: 13,
                        }}
                      >
                        {usr.spent}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => setSelectedUserDetail(usr)}
                          className="transition hover:bg-white/10"
                          style={{
                            background: 'rgba(255, 255, 255, 0.06)',
                            border: '1px solid rgba(255, 255, 255, 0.12)',
                            color: '#cbd5e1',
                            padding: '6px 12px',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div style={{ padding: '0 18px 14px' }}>
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={filteredUsers.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </div>
    </div>
  );
}
