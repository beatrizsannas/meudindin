import React, { useState, useEffect, useContext, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MenuContext } from '../App';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import ConfirmModal from './ConfirmModal';
import DeleteFixedModal from './DeleteFixedModal';
import { CustomSelect } from './CustomSelect';

import { useTransactions } from '../hooks/useTransactions';
import { useQueryClient } from '@tanstack/react-query';

interface Transaction {
  id: string; // ID is string in hook
  description: string;
  amount: number;
  date: string;
  account: string;
  category_id: string;
  category: {
    name: string;
  } | null;
  is_fixed?: boolean;
  fixed_group_id?: string | null;
  exclude_from_global?: boolean; // false = pago/deduz saldo | true = pendente/não deduz
}

// ── Donut Chart by Category ──────────────────────────────────────────────────
const CHART_COLORS = [
  '#228b3b', // green (primary)
  '#ef4444', // red
  '#f59e0b', // amber
  '#3b82f6', // blue
  '#8b5cf6', // purple
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#84cc16', // lime
];

interface DonutSlice {
  name: string;
  amount: number;
  color: string;
  percent: number;
}

interface CategoryDonutChartProps {
  transactions: Array<{ amount: number; category: { name: string } | null }>;
  formatCurrency: (v: number) => string;
}

const CategoryDonutChart: React.FC<CategoryDonutChartProps> = ({ transactions, formatCurrency }) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const slices: DonutSlice[] = useMemo(() => {
    if (transactions.length === 0) return [];

    // Aggregate by category
    const map: Record<string, number> = {};
    for (const t of transactions) {
      const name = t.category?.name || 'Sem categoria';
      map[name] = (map[name] || 0) + t.amount;
    }

    const total = Object.values(map).reduce((a, b) => a + b, 0);
    if (total === 0) return [];

    // Sort descending, keep top 6
    const sorted = Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7);

    return sorted.map(([name, amount], i) => ({
      name,
      amount,
      color: CHART_COLORS[i % CHART_COLORS.length],
      percent: (amount / total) * 100,
    }));
  }, [transactions]);

  if (slices.length === 0) return null;

  // SVG donut
  const R = 52;  // outer radius
  const r = 32;  // inner radius (hole)
  const cx = 68;
  const cy = 68;
  const circumference = 2 * Math.PI * ((R + r) / 2);
  const strokeWidth = R - r;
  const rMid = (R + r) / 2;

  let cumulative = 0;
  const arcs = slices.map((slice) => {
    const dashArray = (slice.percent / 100) * circumference;
    const dashOffset = -cumulative * circumference / 100;
    cumulative += slice.percent;
    return { dashArray, dashOffset };
  });

  const totalAmount = slices.reduce((s, sl) => s + sl.amount, 0);
  const hovered = hoveredIndex !== null ? slices[hoveredIndex] : null;

  return (
    <div className="bg-surface-light dark:bg-surface-dark rounded-2xl p-4 shadow-sm border border-gray-100 dark:border-white/5 mb-5">
      <p className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3">Gastos por categoria</p>

      <div className="flex items-center gap-4">
        {/* SVG Donut */}
        <div className="relative shrink-0">
          <svg width={136} height={136} viewBox="0 0 136 136">
            <circle
              cx={cx} cy={cy} r={rMid}
              fill="none"
              stroke="currentColor"
              strokeWidth={strokeWidth}
              className="text-gray-100 dark:text-gray-800"
            />
            {arcs.map((arc, i) => (
              <circle
                key={i}
                cx={cx} cy={cy} r={rMid}
                fill="none"
                stroke={slices[i].color}
                strokeWidth={hoveredIndex === i ? strokeWidth + 3 : strokeWidth}
                strokeDasharray={`${arc.dashArray} ${circumference}`}
                strokeDashoffset={arc.dashOffset}
                strokeLinecap="round"
                transform={`rotate(-90 ${cx} ${cy})`}
                style={{ transition: 'stroke-width 0.2s ease', cursor: 'pointer' }}
                onMouseEnter={() => setHoveredIndex(i)}
                onMouseLeave={() => setHoveredIndex(null)}
              />
            ))}
          </svg>
          {/* Center: only shows on hover */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            {hovered ? (
              <>
                <p className="text-[10px] font-bold text-gray-500 dark:text-gray-400 text-center leading-tight px-1 truncate max-w-[72px]">{hovered.name}</p>
                <p className="text-base font-extrabold leading-tight" style={{ color: hovered.color }}>{hovered.percent.toFixed(0)}%</p>
              </>
            ) : (
              <span className="material-symbols-outlined text-2xl text-gray-200 dark:text-gray-700">donut_large</span>
            )}
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-col gap-1.5 flex-1 min-w-0">
          {slices.map((slice, i) => (
            <div
              key={i}
              className={`flex items-center gap-2 cursor-pointer rounded-lg px-1.5 py-0.5 transition-colors ${
                hoveredIndex === i ? 'bg-gray-100 dark:bg-white/5' : 'hover:bg-gray-50 dark:hover:bg-white/5'
              }`}
              onMouseEnter={() => setHoveredIndex(i)}
              onMouseLeave={() => setHoveredIndex(null)}
            >
              <span className="size-2.5 rounded-full shrink-0" style={{ backgroundColor: slice.color }} />
              <span className="text-xs font-medium text-gray-700 dark:text-gray-300 truncate flex-1">{slice.name}</span>
              <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 shrink-0 tabular-nums w-[72px] text-right">{formatCurrency(slice.amount)}</span>
              <span className="text-xs font-bold text-gray-900 dark:text-white shrink-0 tabular-nums w-[34px] text-right">{slice.percent.toFixed(0)}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
// ─────────────────────────────────────────────────────────────────────────────

interface Category {
  id: string;
  name: string;
}

const ViewExpenses: React.FC = () => {
  const { session } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { openMenu } = useContext(MenuContext);

  // States
  const [selectedYear, setSelectedYear] = useState<number | 'Todos'>(new Date().getFullYear());
  const [selectedMonthIndex, setSelectedMonthIndex] = useState(new Date().getMonth());
  const [selectedCategory, setSelectedCategory] = useState('Categoria');
  const [selectedAccount, setSelectedAccount] = useState('Conta');
  const [selectedStatus, setSelectedStatus] = useState<'Todos' | 'paid' | 'pending'>('Todos');
  // React Query
  const queryClient = useQueryClient();
  const { data: allTransactions = [], isLoading: transactionsLoading } = useTransactions(session?.user?.id);
  const loading = transactionsLoading;

  // Clone / Selection Logic
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [cloning, setCloning] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showDeleteFixedModal, setShowDeleteFixedModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Detail modal state
  const [selectedExpense, setSelectedExpense] = useState<Transaction | null>(null);

  const toggleSelectionMode = () => {
    setIsSelectionMode(!isSelectionMode);
    setSelectedIds(new Set());
  };

  const toggleSelect = (id: string) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  };

  const isInstallment = (description: string) => {
    // Regex to match (X/Y) pattern
    return /\(\d+\/\d+\)/.test(description);
  };

  const handleClone = async () => {
    // Only proceed (Modal takes care of confirmation)
    setCloning(true);
    try {
      const itemsToClone = allTransactions.filter(t => selectedIds.has(t.id));
      const newTransactions = itemsToClone.map(t => {
        const originalDate = new Date(t.date + 'T12:00:00');
        // Add 1 month
        const nextMonthDate = new Date(originalDate);
        nextMonthDate.setMonth(nextMonthDate.getMonth() + 1);

        // Handle overflow (e.g. Jan 31 -> Feb 28)
        if (nextMonthDate.getDate() !== originalDate.getDate()) {
          nextMonthDate.setDate(0); // Last day of previous month
        }

        return {
          user_id: session?.user.id,
          description: t.description,
          amount: t.amount,
          type: 'expense',
          category_id: t.category_id,
          date: nextMonthDate.toISOString().split('T')[0],
          account: t.account,
          exclude_from_global: true // Cloned expense starts as pending
        };
      });

      const { error } = await supabase.from('transactions').insert(newTransactions);
      if (error) throw error;

      const count = newTransactions.length;
      const suffix = count === 1 ? 'despesa clonada' : 'despesas clonadas';
      showToast(`${count} ${suffix} com sucesso!`, "success");

      setIsSelectionMode(false);
      setSelectedIds(new Set());
      setShowConfirmModal(false);
      await queryClient.invalidateQueries({ queryKey: ['transactions'] });

    } catch (error) {
      console.error(error);
      showToast("Erro ao clonar despesas.", "error");
    } finally {
      setCloning(false);
    }
  };

  const [categories, setCategories] = useState<Category[]>([]);

  const months = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];

  const accounts = ["Todas", "Conta Corrente", "Cartão Visa", "Crédito Nubank", "Dinheiro"];

  // Helper to map category names to icons/colors
  const getCategoryStyle = (catName: string = '') => {
    const name = catName?.toLowerCase() || '';
    if (name.includes('alimentação') || name.includes('supermercado') || name.includes('acompanhamento')) return { icon: 'shopping_cart', colorClass: 'text-orange-600 dark:text-orange-400', bgClass: 'bg-orange-100 dark:bg-orange-900/20' };
    if (name.includes('transporte') || name.includes('uber') || name.includes('veículo') || name.includes('gasolina')) return { icon: 'directions_car', colorClass: 'text-yellow-600 dark:text-yellow-400', bgClass: 'bg-yellow-100 dark:bg-yellow-900/20' };
    if (name.includes('lazer') || name.includes('netflix') || name.includes('cinema')) return { icon: 'movie', colorClass: 'text-purple-600 dark:text-purple-400', bgClass: 'bg-purple-100 dark:bg-purple-900/20' };
    if (name.includes('saúde') || name.includes('farmácia')) return { icon: 'medication', colorClass: 'text-pink-600 dark:text-pink-400', bgClass: 'bg-pink-100 dark:bg-pink-900/20' };
    if (name.includes('veículo') || name.includes('posto')) return { icon: 'local_gas_station', colorClass: 'text-blue-600 dark:text-blue-400', bgClass: 'bg-blue-100 dark:bg-blue-900/20' };

    // Default
    return { icon: 'category', colorClass: 'text-gray-600 dark:text-gray-400', bgClass: 'bg-gray-100 dark:bg-gray-800' };
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const fetchCategories = async () => {
    try {
      const { data, error } = await supabase.from('categories').select('id, name').eq('type', 'expense');
      if (data) setCategories(data);
    } catch (error) {
      console.error(error);
    }
  };

  // Derive filtered transactions
  const transactions = allTransactions.filter(t => {
    // Basic Layout Filters
    if (t.type !== 'expense') return false;

    // 1. Year Filter
    const d = new Date(t.date + 'T12:00:00');
    const year = d.getFullYear();
    if (selectedYear !== 'Todos' && year !== selectedYear) return false;

    // 2. Month Filter
    if (selectedYear !== 'Todos' && selectedMonthIndex !== -1) {
      if (d.getMonth() !== selectedMonthIndex) return false;
    }

    // 3. Account Filter
    if (selectedAccount !== 'Conta' && selectedAccount !== 'Todas') {
      if (t.account !== selectedAccount) return false;
    }

    // 4. Category Filter
    if (selectedCategory !== 'Categoria' && selectedCategory !== 'Todas') {
      if (t.category?.name !== selectedCategory) return false;
    }

    // 5. Status Filter (Pagas / Pendentes)
    if (selectedStatus === 'paid' && t.exclude_from_global) return false;
    if (selectedStatus === 'pending' && !t.exclude_from_global) return false;

    return true;
  });

  // Group by Date for UI
  const groupedTransactions = transactions.reduce((groups, transaction) => {
    const date = transaction.date;
    if (!groups[date]) {
      groups[date] = [];
    }
    groups[date].push(transaction);
    return groups;
  }, {} as Record<string, Transaction[]>);

  // Sorting dates desc
  const sortedDates = Object.keys(groupedTransactions).sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

  const totalAmount = transactions.reduce((sum, t) => sum + t.amount, 0);
  const paidTotal = transactions.filter(t => !t.exclude_from_global).reduce((sum, t) => sum + t.amount, 0);
  const pendingTotal = transactions.filter(t => t.exclude_from_global).reduce((sum, t) => sum + t.amount, 0);

  const formatDateTitle = (dateStr: string) => {
    const d = new Date(dateStr + 'T12:00:00'); // Prevent timezone shift
    const today = new Date();
    today.setHours(12, 0, 0, 0);

    const isToday = d.toDateString() === today.toDateString();

    const day = d.getDate();
    const month = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
    const year = d.getFullYear();

    if (isToday) return `Hoje, ${day} ${month}`;

    // Show year if distinct from selected or current
    if (selectedYear === 'Todos' || selectedYear !== year) {
      return `${day} ${month.charAt(0).toUpperCase() + month.slice(1)} ${year}`;
    }
    return `${day} ${month.charAt(0).toUpperCase() + month.slice(1)}`;
  };

  const formatCurrency = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

  const handleDeleteClick = (transaction: Transaction) => {
    setDeleteTarget(transaction);
    if (transaction.is_fixed) {
      setShowDeleteFixedModal(true);
    } else {
      setShowDeleteModal(true);
    }
  };

  const handleDeleteSingle = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('transactions').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ['transactions'] });
      showToast("Despesa apagada com sucesso!", "success");
    } catch (error) {
      console.error(error);
      showToast("Erro ao apagar despesa!", "error");
    } finally {
      setDeleting(false);
      setShowDeleteModal(false);
      setShowDeleteFixedModal(false);
      setDeleteTarget(null);
    }
  };

  const handleTogglePaid = async (transaction: Transaction) => {
    const isCurrentlyPaid = !transaction.exclude_from_global;
    const newExcludeFromGlobal = isCurrentlyPaid ? true : false;
    const newIsPaid = !isCurrentlyPaid;

    try {
      const { error } = await supabase
        .from('transactions')
        .update({ exclude_from_global: newExcludeFromGlobal })
        .eq('id', transaction.id);
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ['transactions'] });

      if (newIsPaid) {
        showToast('Despesa marcada como paga! Subtraída do saldo acumulado.', 'success');
      } else {
        showToast('Despesa marcada como pendente. Não subtrai do saldo.', 'info');
      }
    } catch (error) {
      console.error(error);
      showToast('Erro ao atualizar status da despesa.', 'error');
    }
  };

  const handleDeleteAllFuture = async () => {
    if (!deleteTarget || !deleteTarget.fixed_group_id) return;
    setDeleting(true);
    try {
      const { error } = await supabase
        .from('transactions')
        .delete()
        .eq('fixed_group_id', deleteTarget.fixed_group_id)
        .gte('date', deleteTarget.date);
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ['transactions'] });
      showToast("Despesas fixas apagadas com sucesso!", "success");
    } catch (error) {
      console.error(error);
      showToast("Erro ao apagar despesas!", "error");
    } finally {
      setDeleting(false);
      setShowDeleteFixedModal(false);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="flex flex-col min-h-full bg-background-light dark:bg-background-dark font-display">
      {/* Header */}
      <div className="sticky top-0 z-30 bg-background-light/90 dark:bg-background-dark/90 backdrop-blur-sm p-4 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to="/" className="cursor-pointer mr-1 p-2 -ml-2 rounded-full hover:bg-surface-variant-light dark:hover:bg-surface-variant-dark text-[#111814] dark:text-white transition-colors">
            <span className="material-symbols-outlined">arrow_back</span>
          </Link>
          <h2 className="text-xl font-bold leading-tight tracking-tight text-[#111814] dark:text-white">Despesas</h2>
        </div>
        
        <div className="flex items-center gap-2">
          {isSelectionMode && selectedIds.size > 0 && (
            <button
              onClick={() => setShowConfirmModal(true)}
              disabled={cloning}
              className="text-sm font-bold text-white bg-primary px-3 py-1.5 rounded-full shadow-sm hover:brightness-110 transition-all flex items-center gap-1"
            >
              {cloning ? '...' : 'Clonar'}
              <span className="material-symbols-outlined text-[16px]">content_copy</span>
            </button>
          )}
          <button
            onClick={toggleSelectionMode}
            className={`text-sm font-bold px-3 py-1.5 rounded-full transition-colors ${isSelectionMode
                ? 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400'
                : 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
              }`}
          >
            {isSelectionMode ? 'Cancelar' : 'Selecionar'}
          </button>
          <button
            onClick={openMenu}
            className="md:hidden cursor-pointer flex items-center justify-center rounded-full size-10 hover:bg-surface-variant-light dark:hover:bg-surface-variant-dark transition-colors relative"
          >
            <span className="material-symbols-outlined text-gray-700 dark:text-gray-200">menu</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-0 pt-4 px-4 pb-24">
        {/* Filters & Summary */}
        {/* Main Card */}
        <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#2d1114] to-[#401217] dark:from-[#351518] dark:to-[#220d0f] p-6 shadow-lg text-white mb-6">
          <div className="absolute -right-12 -top-12 size-40 rounded-full bg-red-500/10 blur-2xl"></div>
          <div className="absolute -left-12 -bottom-12 size-32 rounded-full bg-red-500/5 blur-xl"></div>
          <div className="relative z-10 flex flex-col gap-6">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#ffb3b8]">
                  <span className="material-symbols-outlined text-lg">calendar_today</span>
                  {/* WCAG: #ffb3b8 sobre #2d1114 = contraste alto ✅ */}
                  <p className="text-xs font-semibold tracking-widest uppercase">Total de saídas</p>
                </div>
              </div>
              <div className="flex items-baseline gap-1 mt-2">
                <h1 className="text-4xl font-bold tracking-tight">{formatCurrency(totalAmount)}</h1>
              </div>
              {/* Breakdown de Pago vs Pendente */}
              <div className="flex items-center gap-3 mt-1 text-xs text-[#ffb3b8] font-medium flex-wrap">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-emerald-400"></span>
                  <span>Pago: {formatCurrency(paidTotal)}</span>
                </span>
                <span>•</span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-amber-400"></span>
                  <span>Pendente: {formatCurrency(pendingTotal)}</span>
                </span>
              </div>
            </div>
            <button
              onClick={() => navigate('/register', { state: { type: 'expense' } })}
              className="w-full flex items-center justify-center gap-2 bg-red-500 hover:bg-red-600 text-white font-bold py-2.5 px-4 rounded-xl transition-colors text-sm shadow-md shadow-red-500/20"
            >
              <span className="material-symbols-outlined text-xl icon-filled">add</span>
              <span>Nova Despesa</span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 overflow-x-auto scrollbar-hide pb-2 -mx-4 px-4 mb-2 mt-4">
          {/* Year Filter */}
          <CustomSelect
            value={selectedYear}
            onChange={(val) => setSelectedYear(val === 'Todos' ? 'Todos' : Number(val))}
            options={[
              { value: 'Todos', label: 'Todos (Ano)' },
              ...Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map(y => ({ value: y, label: String(y) })),
            ]}
            minWidth="min-w-[130px]"
          />

          {/* Month Filter */}
          {selectedYear !== 'Todos' && (
            <CustomSelect
              value={selectedMonthIndex}
              onChange={(val) => setSelectedMonthIndex(Number(val))}
              options={[
                { value: -1, label: 'Todos os Meses' },
                ...months.map((m, i) => ({ value: i, label: m })),
              ]}
              minWidth="min-w-[140px]"
            />
          )}

          {/* Category Filter */}
          <CustomSelect
            value={selectedCategory}
            onChange={setSelectedCategory}
            options={[
              { value: 'Categoria', label: 'Categoria' },
              { value: 'Todas', label: 'Todas' },
              ...categories.map(c => ({ value: c.name, label: c.name })),
            ]}
            minWidth="min-w-[130px]"
          />

          {/* Status Filter */}
          <CustomSelect
            value={selectedStatus}
            onChange={(val) => setSelectedStatus(val as 'Todos' | 'paid' | 'pending')}
            options={[
              { value: 'Todos', label: 'Todos os Status' },
              { value: 'pending', label: 'Pendentes' },
              { value: 'paid', label: 'Pagas' },
            ]}
            minWidth="min-w-[140px]"
          />
          
          <div className="w-1"></div>
        </div>

        {/* Category Distribution Chart */}
        <CategoryDonutChart transactions={transactions} formatCurrency={formatCurrency} />

        {/* List Section */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-lg font-bold leading-tight text-[#111814] dark:text-white">Histórico</h3>
            <div className="flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-400">
              <span>Ordenado por data</span>
              <span className="material-symbols-outlined text-sm">arrow_downward</span>
            </div>
          </div>

          <div className="flex flex-col gap-6">
          {loading ? (
            <p className="text-center text-gray-500">Carregando...</p>
          ) : sortedDates.length === 0 ? (
            <p className="text-center text-gray-500">Nenhuma despesa encontrada.</p>
          ) : (
            sortedDates.map(dateStr => (
              <div key={dateStr} className="flex flex-col gap-3">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{formatDateTitle(dateStr)}</h3>
                  <span className="text-xs font-medium text-red-500 dark:text-red-400">
                    - {formatCurrency(groupedTransactions[dateStr].reduce((acc, t) => acc + t.amount, 0))}
                  </span>
                </div>

                {groupedTransactions[dateStr].map(transaction => {
                  const style = getCategoryStyle(transaction.category?.name);
                  const isPaid = !transaction.exclude_from_global;

                  return (
                    <div
                      key={transaction.id}
                      onClick={() => !isSelectionMode && setSelectedExpense(transaction as Transaction)}
                      className={`relative group flex flex-col gap-2.5 p-3.5 rounded-2xl bg-surface-light dark:bg-surface-dark border ${
                        isPaid
                          ? 'border-gray-100 dark:border-white/5'
                          : 'border-amber-200/80 dark:border-amber-500/20 bg-amber-50/20 dark:bg-amber-950/10'
                      } hover:border-primary/30 transition-all shadow-sm ${!isSelectionMode ? 'cursor-pointer active:scale-[0.98]' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className={`flex items-center justify-center size-11 rounded-2xl ${style.bgClass} ${style.colorClass} shrink-0`}>
                            <span className="material-symbols-outlined text-2xl">{style.icon}</span>
                          </div>

                          <div className="min-w-0">
                            <p className={`text-[15px] font-bold text-[#111814] dark:text-white truncate ${isSelectionMode && isInstallment(transaction.description) ? 'opacity-50' : ''}`}>
                              {transaction.description}
                            </p>
                            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                              <span className="text-xs text-gray-500 dark:text-gray-400">{transaction.account || 'Conta'}</span>
                              <span className="text-gray-300 dark:text-gray-600">•</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 font-semibold border border-gray-200/50 dark:border-gray-700">
                                {transaction.category?.name}
                              </span>
                              {(transaction as Transaction).is_fixed && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-primary/10 text-emerald-700 dark:text-primary font-bold flex items-center gap-0.5 border border-primary/20">
                                  <span className="material-symbols-outlined" style={{ fontSize: '10px' }}>repeat</span>
                                  Fixa
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <p className="text-sm font-bold text-red-600 dark:text-red-400 whitespace-nowrap">
                              - {formatCurrency(transaction.amount)}
                            </p>
                            {isPaid ? (
                              <span className="text-[10px] uppercase tracking-wider font-bold text-emerald-800 dark:text-primary bg-primary/10 px-1.5 py-0.5 rounded-md inline-block mt-0.5">
                                Pago
                              </span>
                            ) : (
                              <span className="text-[10px] uppercase tracking-wider font-semibold text-amber-700 dark:text-amber-400 bg-amber-100/80 dark:bg-amber-900/30 px-1.5 py-0.5 rounded-md inline-block mt-0.5">
                                Pendente
                              </span>
                            )}
                          </div>

                          {/* Action Buttons */}
                          <div className="flex items-center gap-0.5">
                            {isSelectionMode ? (
                              <button
                                onClick={(e) => { e.stopPropagation(); !isInstallment(transaction.description) && toggleSelect(transaction.id); }}
                                disabled={isInstallment(transaction.description)}
                                className={`size-7 flex items-center justify-center rounded-full transition-colors border ${selectedIds.has(transaction.id)
                                  ? 'bg-primary border-primary text-white'
                                  : 'bg-transparent border-gray-300 dark:border-gray-600 text-transparent'
                                  } disabled:opacity-30 disabled:cursor-not-allowed`}
                              >
                                {selectedIds.has(transaction.id) && <span className="material-symbols-outlined text-[16px]">check</span>}
                              </button>
                            ) : (
                              <>
                                <Link
                                  to="/register"
                                  state={{ transaction, type: 'expense' }}
                                  onClick={(e) => e.stopPropagation()}
                                  className="size-8 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-white/10 text-gray-400 hover:text-primary transition-colors"
                                  title="Editar"
                                >
                                  <span className="material-symbols-outlined text-[18px]">edit</span>
                                </Link>
                                <button
                                  onClick={(e) => { e.stopPropagation(); handleDeleteClick(transaction as Transaction); }}
                                  className="size-8 flex items-center justify-center rounded-full hover:bg-red-50 dark:hover:bg-red-900/20 text-gray-400 hover:text-red-500 transition-colors"
                                  title="Excluir"
                                >
                                  <span className="material-symbols-outlined text-[18px]">delete</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Footer do Card com o Toggle "Marcar como Pago" */}
                      {!isSelectionMode && (
                        <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-white/5">
                          <label
                            className="flex items-center gap-2 cursor-pointer group/check"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="relative flex items-center">
                              <input
                                type="checkbox"
                                checked={isPaid}
                                onChange={() => handleTogglePaid(transaction as Transaction)}
                                className="peer h-4 w-4 cursor-pointer appearance-none rounded border border-gray-300 dark:border-white/20 bg-background-light dark:bg-white/5 checked:bg-primary checked:border-primary transition-all"
                              />
                              <span className="material-symbols-outlined absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[#ffffff] opacity-0 peer-checked:opacity-100 pointer-events-none text-[14px]">check</span>
                            </div>
                            <span className={`text-xs font-semibold transition-colors select-none ${isPaid ? 'text-emerald-700 dark:text-primary font-bold' : 'text-gray-500 group-hover/check:text-emerald-700 dark:group-hover/check:text-primary'}`}>
                              {isPaid ? 'Pago' : 'Marcar como Pago'}
                            </span>
                          </label>

                          <span className="text-[10px] text-gray-400 dark:text-gray-500 font-medium">
                            {isPaid ? 'Subtrai do saldo' : 'Não subtrai do saldo'}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
        </div>
        <div className="h-6"></div>
      </div>

      {/* Delete Confirmation Modal (normal expense) */}
      <ConfirmModal
        isOpen={showDeleteModal}
        onClose={() => { setShowDeleteModal(false); setDeleteTarget(null); }}
        onConfirm={handleDeleteSingle}
        isLoading={deleting}
        isDestructive
        title="Apagar Despesa"
        description="Tem certeza que deseja apagar esta despesa? Esta ação não pode ser desfeita."
        confirmText="Apagar"
        cancelText="Cancelar"
      />

      {/* Delete Fixed Expense Modal */}
      <DeleteFixedModal
        isOpen={showDeleteFixedModal}
        onClose={() => { setShowDeleteFixedModal(false); setDeleteTarget(null); }}
        onDeleteSingle={handleDeleteSingle}
        onDeleteAll={handleDeleteAllFuture}
        isLoading={deleting}
      />

      {/* Confirmation Modal (clone) */}
      <ConfirmModal
        isOpen={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        onConfirm={handleClone}
        isLoading={cloning}
        title="Clonar Despesas"
        description={`Deseja clonar ${selectedIds.size} ${selectedIds.size === 1 ? 'despesa' : 'despesas'} para o mês seguinte?`}
        confirmText="Clonar"
        cancelText="Cancelar"
      />

      {/* Expense Detail Bottom Sheet */}
      {selectedExpense && (() => {
        const exp = selectedExpense;
        const style = getCategoryStyle(exp.category?.name);
        const expDate = new Date(exp.date + 'T12:00:00');
        const formattedDate = expDate.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        return (
          <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={() => setSelectedExpense(null)}>
            <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
            <div
              className="relative w-full max-w-md bg-background-light dark:bg-[#1c2e24] rounded-t-3xl shadow-2xl border-t border-gray-100 dark:border-gray-800 p-6 pb-10 animate-in slide-in-from-bottom-4 duration-300"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full mx-auto mb-6" />

              <div className="flex items-center gap-4 mb-6">
                <div className={`flex items-center justify-center size-14 rounded-2xl ${style.bgClass} ${style.colorClass} shrink-0`}>
                  <span className="material-symbols-outlined text-[28px]">{style.icon}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xl font-extrabold text-[#111814] dark:text-white truncate">{exp.description}</p>
                  <p className="text-2xl font-bold text-red-500 dark:text-red-400 mt-0.5">- {formatCurrency(exp.amount)}</p>
                </div>
              </div>

              <div className="flex flex-col gap-3 bg-gray-50 dark:bg-background-dark rounded-2xl p-4 mb-6">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px]">calendar_today</span>
                    Data
                  </span>
                  <span className="text-sm font-bold text-[#111814] dark:text-white capitalize">{formattedDate}</span>
                </div>
                <div className="h-px bg-gray-200 dark:bg-white/5" />
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px]">category</span>
                    Categoria
                  </span>
                  <span className="text-sm font-bold text-[#111814] dark:text-white">{exp.category?.name || '—'}</span>
                </div>
                <div className="h-px bg-gray-200 dark:bg-white/5" />
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px]">account_balance</span>
                    Conta
                  </span>
                  <span className="text-sm font-bold text-[#111814] dark:text-white">{exp.account || 'Conta Corrente'}</span>
                </div>
                {exp.is_fixed && (
                  <>
                    <div className="h-px bg-gray-200 dark:bg-white/5" />
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px]">repeat</span>
                        Tipo
                      </span>
                      <span className="text-sm font-bold text-primary flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">repeat</span>
                        Despesa Fixa
                      </span>
                    </div>
                  </>
                )}
                <div className="h-px bg-gray-200 dark:bg-white/5" />
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px]">
                      {!exp.exclude_from_global ? 'check_circle' : 'pending'}
                    </span>
                    Status
                  </span>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                    !exp.exclude_from_global
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-primary'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400'
                  }`}>
                    {!exp.exclude_from_global ? 'Pago (Subtraído do saldo)' : 'Pendente (Não subtrai)'}
                  </span>
                </div>
              </div>

              {/* Botão de alternar Pago / Pendente no modal */}
              <button
                onClick={() => {
                  handleTogglePaid(exp);
                  setSelectedExpense({ ...exp, exclude_from_global: !exp.exclude_from_global });
                }}
                className={`w-full py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 mb-3 transition-all active:scale-[0.98] ${
                  !exp.exclude_from_global
                    ? 'bg-amber-100 hover:bg-amber-200 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">
                  {!exp.exclude_from_global ? 'undo' : 'check_circle'}
                </span>
                {!exp.exclude_from_global ? 'Marcar como Pendente' : 'Marcar como Pago'}
              </button>

              <div className="grid grid-cols-2 gap-3">
                <Link
                  to="/register"
                  state={{ transaction: exp, type: 'expense' }}
                  className="flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-sm bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                  onClick={() => setSelectedExpense(null)}
                >
                  <span className="material-symbols-outlined text-[18px]">edit</span>
                  Editar
                </Link>
                <button
                  onClick={() => { setSelectedExpense(null); handleDeleteClick(exp); }}
                  className="flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-sm bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]">delete</span>
                  Apagar
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default ViewExpenses;