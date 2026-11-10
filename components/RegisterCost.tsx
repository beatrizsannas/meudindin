import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import Button from './Button';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useQueryClient } from '@tanstack/react-query';

interface Category {
  id: string;
  name: string;
  type: string;
}

// ── Custom category dropdown (matches app design, avoids native select arrow duplication) ──
interface CategoryDropdownProps {
  categoryId: string;
  onChange: (id: string) => void;
  options: Category[];
  transactionType: 'expense' | 'income';
}

const CategoryDropdown: React.FC<CategoryDropdownProps> = ({ categoryId, onChange, options, transactionType }) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number; showAbove: boolean }>({
    left: 0, top: 0, width: 0, maxHeight: 240, showAbove: false,
  });

  const selectedLabel = options.find(o => o.id === categoryId)?.name ?? '';
  const accentColor = transactionType === 'expense' ? '#c0392b' : '#228b3b';
  const ringClass = transactionType === 'expense' ? 'focus:ring-[#c0392b]/40' : 'focus:ring-primary/40';

  const updatePosition = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const showAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
    const maxH = Math.min(260, Math.max(120, showAbove ? spaceAbove : spaceBelow));
    if (showAbove) {
      setCoords({ left: rect.left, bottom: window.innerHeight - rect.top + 4, width: rect.width, maxHeight: maxH, showAbove: true });
    } else {
      setCoords({ left: rect.left, top: rect.bottom + 4, width: rect.width, maxHeight: maxH, showAbove: false });
    }
  };

  useEffect(() => {
    if (open) {
      updatePosition();
      window.addEventListener('scroll', updatePosition, true);
      window.addEventListener('resize', updatePosition);
    }
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current && !containerRef.current.contains(e.target as Node) &&
        dropdownRef.current && !dropdownRef.current.contains(e.target as Node)
      ) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-2 w-full h-12 bg-background-light dark:bg-background-dark border border-gray-200 dark:border-white/10 rounded-xl px-4 text-sm font-medium text-left shadow-sm focus:outline-none focus:ring-2 ${ringClass} transition-all`}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className={`flex-1 truncate ${selectedLabel ? 'text-[#111814] dark:text-white' : 'text-gray-400 dark:text-gray-500'}`}>
          {selectedLabel || 'Selecione uma categoria...'}
        </span>
        <span
          className="material-symbols-outlined text-gray-400 dark:text-gray-500 text-[22px] shrink-0 transition-transform duration-200"
          style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}
        >
          expand_more
        </span>
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={dropdownRef}
          style={{
            position: 'fixed',
            ...(coords.showAbove ? { bottom: coords.bottom } : { top: coords.top }),
            left: coords.left,
            width: coords.width,
            maxHeight: `${coords.maxHeight}px`,
            zIndex: 9999,
          }}
          className="bg-background-light dark:bg-surface-dark border border-gray-200 dark:border-white/10 rounded-2xl shadow-xl overflow-y-auto custom-scrollbar animate-dropdown py-1"
          role="listbox"
        >
          {options.length === 0 && (
            <p className="px-4 py-3 text-sm text-gray-400">Carregando categorias...</p>
          )}
          {options.map(cat => {
            const isSelected = cat.id === categoryId;
            return (
              <button
                key={cat.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => { onChange(cat.id); setOpen(false); }}
                className="flex items-center justify-between w-full px-4 py-3 text-sm font-medium text-left transition-colors hover:bg-gray-50 dark:hover:bg-white/5"
                style={isSelected ? { color: accentColor, fontWeight: 700, backgroundColor: `${accentColor}10` } : { color: undefined }}
              >
                <span>{cat.name}</span>
                {isSelected && (
                  <span className="material-symbols-outlined text-[18px]" style={{ color: accentColor }}>check</span>
                )}
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </div>
  );
};

const RegisterCost: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { session } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [transactionType, setTransactionType] = useState<'expense' | 'income'>('expense');
  const [editId, setEditId] = useState<string | null>(null);
  const [excludeFromGlobal, setExcludeFromGlobal] = useState<boolean>(true);

  const CACHE_KEY = 'meudindin_categories_cache';

  // Inicializa com cache local para aparecer instantaneamente
  const [categories, setCategories] = useState<Category[]>(() => {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [categoryId, setCategoryId] = useState<string>('');

  // Amount is a string to handle masked input: "1.234,56"
  const [amount, setAmount] = useState('');

  // New state for Compras/Installments
  const [installments, setInstallments] = useState(1);
  const [paymentStartDate, setPaymentStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [isInstallment, setIsInstallment] = useState(false);
  const [isFixed, setIsFixed] = useState(false);
  const [isScanner, setIsScanner] = useState(false);

  const [description, setDescription] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchCategories();
  }, [session]);

  // Masking Function
  const formatCurrency = (value: string) => {
    // 1. Remove all non-digits
    const numericValue = value.replace(/\D/g, '');

    // 2. Handle empty case
    if (!numericValue) return '';

    // 3. Convert to float (cents -> dollars/reais)
    const floatValue = parseFloat(numericValue) / 100;

    // 4. Format to BRL locale
    return floatValue.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setAmount(formatCurrency(val));
  };

  // Helper to parse "1.234,56" back to 1234.56
  const parseCurrency = (strVal: string) => {
    if (!strVal) return 0;
    // Remove "R$", trim, remove dots (thousands), replace comma with dot
    const clean = strVal.replace(/\./g, '').replace(',', '.');
    return parseFloat(clean);
  };

  const fetchCategories = async () => {
    try {
      const { data, error } = await supabase
        .from('categories')
        .select('id, name, type, icon, color_theme');

      if (error) throw error;
      if (data) {
        setCategories(data);
        // Salva no cache para próxima abertura ser instantânea
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch {}
      }
    } catch (error) {
      console.error('Error fetching categories:', error);
    }
  };

  // Filter categories by current transaction type
  const availableCategories = categories
    .filter(c => c.type === transactionType)
    .sort((a, b) => {
      const aName = a.name.toLowerCase();
      const bName = b.name.toLowerCase();
      if (aName === 'avulsas') return -1;
      if (bName === 'avulsas') return 1;
      if (aName === 'outros') return 1;
      if (bName === 'outros') return -1;
      return a.name.localeCompare(b.name, 'pt-BR');
    });

  // Detect if selected category is "Compras"
  // No longer auto-detect Compras
  /* 
  useEffect(() => {
    const cat = categories.find(c => c.id === categoryId);
    setIsCompras(cat?.name.toLowerCase() === 'compras');
  }, [categoryId, categories]);
  */

  // Resetar categoria ao trocar tipo (e não preencher automaticamente)
  useEffect(() => {
    if (!editId) {
      setCategoryId('');
    }
  }, [transactionType]);

  // Check for navigation state
  useEffect(() => {
    if (location.state) {
      if (location.state.transaction) {
        const t = location.state.transaction;
        setEditId(t.id);
        // Format initial value for edit
        setAmount(t.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
        setDescription(t.description);
        setDate(t.date);
        setTransactionType(t.type || 'expense');
        setCategoryId(t.category_id);
        setPaymentMethod(t.payment_method || '');
        // ✅ Preserve exclude_from_global so it doesn't get reset to false on save
        setExcludeFromGlobal(t.exclude_from_global ?? false);
        // Preserve is_fixed on edit (readonly — cannot change fixed status when editing)
        setIsFixed(t.is_fixed ?? false);
      }
      else {
        if (location.state.type) {
          setTransactionType(location.state.type as 'expense' | 'income');
        }
        if (location.state.scannedData) {
          setIsScanner(true);
          const data = location.state.scannedData;
          if (data.amount) {
            // Handle scanned amount which might be string or number
            // Force parse to float then format
            const parsed = typeof data.amount === 'string' ? parseFloat(data.amount) : data.amount;
            setAmount(parsed.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
          }
          if (data.date) setDate(data.date);
          if (data.description) setDescription(data.description);
          if (data.category && categories.length > 0) {
            const catLower = data.category.toLowerCase();
            const match = categories.find(c => {
              if (c.name.toLowerCase() === catLower) return true;
              return false;
            });
            if (match) {
              setTransactionType(match.type as 'expense' | 'income');
              setCategoryId(match.id);
            }
          }
        }
      }
    }
  }, [location.state, categories]);

  const handleTransactionTypeChange = (type: 'expense' | 'income') => {
    setTransactionType(type);
    if (!editId) {
      // Receitas entram no saldo acumulado (excludeFromGlobal = false)
      // Despesas nascem como pendentes até serem marcadas como pagas (excludeFromGlobal = true)
      setExcludeFromGlobal(type === 'expense');
    }
  };

  const handleSave = async () => {
    // 0. Verify Session
    if (!session?.user?.id) {
      showToast("Sessão inválida. Por favor faça login novamente.", "error");
      return;
    }

    const finalCategoryId = categoryId;
    // No more creation of temp categories here logic removed

    const valueToSave = parseCurrency(amount);

    if (!description || !amount || !finalCategoryId) {
      showToast("Por favor, preencha todos os campos.", "warning");
      return;
    }

    if (valueToSave <= 0) {
      showToast("O valor deve ser maior que zero.", "warning");
      return;
    }

    if (isInstallment && (installments < 1 || !paymentStartDate)) {
      showToast("Por favor, verifique as parcelas e data de pagamento.", "warning");
      return;
    }

    setLoading(true);
    try {
      if (editId) {
        // Update existing — preserve all original fields including exclude_from_global
        const { error } = await supabase
          .from('transactions')
          .update({
            description,
            amount: valueToSave,
            type: transactionType,
            category_id: finalCategoryId,
            date,
            account: 'Conta Corrente',
            payment_method: paymentMethod || null,
            // ✅ CRITICAL: preserve this field — if missing, defaults to false
            // which wrongly includes previously excluded transactions in global totals
            exclude_from_global: excludeFromGlobal
          })
          .eq('id', editId);
        if (error) throw error;
        showToast(transactionType === 'expense' ? "Despesa atualizada com sucesso!" : "Receita atualizada com sucesso!", "success");

      } else {
        // Create New
        if (isInstallment && installments > 1) {
          const totalVal = valueToSave;
          const installmentVal = totalVal / installments;
          const transactionsToInsert = [];

          for (let i = 0; i < installments; i++) {
            // Robust month calculation handling end-of-month overflow
            const [y, m, d] = paymentStartDate.split('-').map(Number); // YYYY, MM, DD
            // Date.UTC months are 0-indexed (MM-1). parts[1] is 1-indexed.
            const targetMonthIndex = (m - 1) + i;

            const dateObj = new Date(Date.UTC(y, targetMonthIndex, d));

            // Check for overflow (e.g. Jan 31 -> Feb 28/Mar 3 mismatch)
            if (dateObj.getUTCDate() !== d) {
              // If day mismatch, it means we overflowed. Set to 0 (last day of prev month)
              // This gives us Feb 28 for Jan 31 + 1 month
              dateObj.setUTCDate(0);
            }

            const isoDate = dateObj.toISOString().split('T')[0];

            transactionsToInsert.push({
              user_id: session?.user.id,
              description: `${description} (${i + 1}/${installments})`,
              amount: installmentVal,
              type: transactionType,
              category_id: finalCategoryId,
              date: isoDate,
              account: 'Conta Corrente',
              payment_method: paymentMethod || null,
              // Despesas nascem como "pendente" a menos que marcado como já pago
              exclude_from_global: transactionType === 'expense' ? excludeFromGlobal : false,
            });
          }

          const { error } = await supabase.from('transactions').insert(transactionsToInsert);
          if (error) throw error;
        } else if (isFixed) {
          // Fixed expense — create 12 monthly entries with shared group ID
          const groupId = crypto.randomUUID();
          const fixedTransactions = [];
          const [y, m, d] = date.split('-').map(Number);

          for (let i = 0; i < 12; i++) {
            const targetMonthIndex = (m - 1) + i;
            const dateObj = new Date(Date.UTC(y, targetMonthIndex, d));
            if (dateObj.getUTCDate() !== d) {
              dateObj.setUTCDate(0);
            }
            fixedTransactions.push({
              user_id: session?.user.id,
              description,
              amount: valueToSave,
              type: transactionType,
              category_id: finalCategoryId,
              date: dateObj.toISOString().split('T')[0],
              account: 'Conta Corrente',
              is_fixed: true,
              fixed_group_id: groupId,
              payment_method: paymentMethod || null,
              exclude_from_global: transactionType === 'expense' ? excludeFromGlobal : false,
            });
          }

          const { error } = await supabase.from('transactions').insert(fixedTransactions);
          if (error) throw error;
        } else {
          // Single
          const { error } = await supabase
            .from('transactions')
            .insert({
              user_id: session?.user.id,
              description,
              amount: valueToSave,
              type: transactionType,
              category_id: finalCategoryId,
              date,
              account: 'Conta Corrente',
              payment_method: paymentMethod || null,
              // Despesas nascem como "pendente" a menos que marcado como já pago
              exclude_from_global: transactionType === 'expense' ? excludeFromGlobal : false,
            });
          if (error) throw error;
        }
        showToast(transactionType === 'expense' ? "Despesa cadastrada com sucesso!" : "Receita cadastrada com sucesso!", "success");
      }

      await queryClient.invalidateQueries({ queryKey: ['transactions'] });

      navigate(-1);
    } catch (error) {
      console.error('Error saving transaction:', error);
      showToast("Erro ao salvar.", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col bg-background-light dark:bg-background-dark min-h-full">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-surface-light dark:bg-surface-dark shadow-sm px-4 pt-4 pb-2">
        <div className="flex items-center justify-between">
          <button onClick={() => navigate(-1)} className="flex size-12 items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
            <span className="material-symbols-outlined text-[#111814] dark:text-white">arrow_back</span>
          </button>
          <h2 className="text-[#111814] dark:text-white text-lg font-bold leading-tight tracking-[-0.015em] flex-1 text-center pr-12">
            {editId ? 'Editar' : 'Registrar'} {transactionType === 'expense' ? 'Despesa' : 'Receita'}
          </h2>
        </div>
      </header>

      <main className="p-4 flex flex-col gap-6 pb-32">
        {/* Transaction Type Toggle */}
        <div className="w-full">
          <div className="flex h-12 w-full items-center justify-center rounded-lg bg-gray-200 dark:bg-[#2e2525] p-1">
            <button
              onClick={() => handleTransactionTypeChange('expense')}
              className={`flex h-full grow items-center justify-center overflow-hidden rounded-md px-2 text-sm font-bold leading-normal transition-all ${
                transactionType === 'expense'
                  ? 'bg-[#c0392b] text-white shadow-sm'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              <span className="truncate">Despesa</span>
            </button>
            <button
              onClick={() => handleTransactionTypeChange('income')}
              className={`flex h-full grow items-center justify-center overflow-hidden rounded-md px-2 text-sm font-bold leading-normal transition-all ${
                transactionType === 'income'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              <span className="truncate">Receita</span>
            </button>
          </div>
        </div>

        {/* Input Card */}
        <div className="bg-background-light dark:bg-surface-dark rounded-xl p-4 shadow-sm border border-gray-200 dark:border-white/5 flex flex-col gap-5">
          {/* Amount Input (Large) */}
          <div className="flex flex-col gap-2">
            <label className="text-gray-500 dark:text-gray-400 text-sm font-medium">Valor</label>
            <div className="relative flex items-center">
              <span className={`absolute left-4 font-bold text-xl ${
                transactionType === 'expense' ? 'text-[#c0392b]' : 'text-emerald-700 dark:text-primary'
              }`}>R$</span>
              <input
                className={`w-full bg-background-light dark:bg-background-dark rounded-lg h-16 pl-12 pr-4 text-2xl font-bold text-[#111814] dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600 border-none transition-all outline-none ${
                  transactionType === 'expense' ? 'focus:ring-2 focus:ring-[#c0392b]/50' : 'focus:ring-2 focus:ring-primary/50'
                }`}
                inputMode="numeric"
                placeholder="0,00"
                type="text"
                value={amount}
                onChange={handleAmountChange}
                autoFocus
              />
            </div>
          </div>

          {/* Date and Description */}
          <div className="flex flex-col sm:flex-row gap-4">
            {/* Increased min-width to prevent date clipping */}
            <label className="flex flex-col min-w-[170px] flex-1 gap-2">
              <span className="text-gray-500 dark:text-gray-400 text-sm font-medium">Data</span>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 text-[20px] pointer-events-none">calendar_today</span>
                <input
                  className="w-full bg-background-light dark:bg-background-dark rounded-lg h-12 pl-10 pr-2 text-base font-normal text-[#111814] dark:text-white border-none focus:ring-1 focus:ring-primary placeholder:text-gray-400 outline-none"
                  type="date"
                  style={{ colorScheme: 'light dark' }}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
            </label>
            <label className="flex flex-col flex-[2] gap-2">
              <span className="text-gray-500 dark:text-gray-400 text-sm font-medium">Descrição</span>
              <input
                className="w-full bg-background-light dark:bg-background-dark rounded-lg h-12 px-4 text-base font-normal text-[#111814] dark:text-white border-none focus:ring-1 focus:ring-primary placeholder:text-gray-400 dark:placeholder:text-gray-600 outline-none"
                placeholder={transactionType === 'expense' ? "Ex: Jantar, Gasolina" : "Ex: Adiantamento, Bônus"}
                value={description}
                maxLength={30}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
          </div>

          {/* Category Selection — Custom Dropdown */}
          <div className="flex flex-col gap-2">
            <span className="text-gray-500 dark:text-gray-400 text-sm font-medium">
              Categoria
              <span className="text-red-500 ml-1" title="Campo obrigatório">*</span>
            </span>
            <CategoryDropdown
              categoryId={categoryId}
              onChange={setCategoryId}
              options={availableCategories}
              transactionType={transactionType}
            />
          </div>

          {/* Payment Method */}
          <div className="flex flex-col gap-2">
            <label className="text-gray-500 dark:text-gray-400 text-sm font-medium">
              Método de Pagamento
            </label>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined absolute left-3 text-gray-400 dark:text-gray-500 text-[20px] pointer-events-none">payments</span>
              <input
                className="w-full bg-background-light dark:bg-background-dark rounded-lg h-12 pl-10 pr-4 text-sm font-normal text-[#111814] dark:text-white border-none focus:ring-1 focus:ring-gray-300 dark:focus:ring-white/20 placeholder:text-gray-400 dark:placeholder:text-gray-600 outline-none transition-all"
                placeholder={transactionType === 'income' ? 'Ex: Crédito em conta' : 'Ex: Pix do Banco Santander'}
                value={paymentMethod}
                maxLength={60}
                onChange={(e) => setPaymentMethod(e.target.value)}
              />
            </div>
          </div>

          {/* Transaction Type Specific Fields */}
          {transactionType === 'expense' && (
            <>
              {/* Parcelar toggle */}
              <div className={`flex items-center justify-between py-2 ${isScanner || isFixed ? 'opacity-50 pointer-events-none' : ''}`}>
                <div className="flex flex-col">
                  <span className="text-gray-500 dark:text-gray-400 text-sm font-medium">Parcelar?</span>
                  {isScanner && <span className="text-xs text-red-400">Indisponível via Scanner</span>}
                </div>
                <button
                  disabled={isScanner || isFixed}
                  onClick={() => setIsInstallment(!isInstallment)}
                  className={`w-12 h-6 rounded-full relative transition-colors ${isInstallment ? 'bg-[#c0392b]' : 'bg-gray-300 dark:bg-gray-700'}`}
                >
                  <div className={`absolute top-1 left-1 bg-background-light w-4 h-4 rounded-full transition-transform ${isInstallment ? 'translate-x-6' : ''}`} />
                </button>
              </div>

              {/* Despesa Fixa toggle — only for new expenses */}
              {!editId && (
                <div className={`flex items-center justify-between py-2 ${isInstallment ? 'opacity-50 pointer-events-none' : ''}`}>
                  <div className="flex flex-col">
                    <span className="text-gray-500 dark:text-gray-400 text-sm font-medium">Despesa Fixa?</span>
                    {isFixed && <span className="text-xs text-[#c0392b]">Repete por 12 meses</span>}
                  </div>
                  <button
                    disabled={isInstallment}
                    onClick={() => setIsFixed(!isFixed)}
                    className={`w-12 h-6 rounded-full relative transition-colors ${isFixed ? 'bg-[#c0392b]' : 'bg-gray-300 dark:bg-gray-700'}`}
                  >
                    <div className={`absolute top-1 left-1 bg-background-light w-4 h-4 rounded-full transition-transform ${isFixed ? 'translate-x-6' : ''}`} />
                  </button>
                </div>
              )}

              {/* Já foi paga? toggle */}
              <div className="flex items-center justify-between py-2 border-t border-gray-100 dark:border-white/5">
                <div className="flex flex-col">
                  <span className="text-gray-700 dark:text-gray-300 text-sm font-medium">Despesa já paga?</span>
                  <span className="text-xs text-gray-400 dark:text-gray-500">
                    {!excludeFromGlobal ? 'Subtrai do saldo acumulado' : 'Fica pendente (não subtrai do saldo)'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setExcludeFromGlobal(!excludeFromGlobal)}
                  className={`w-12 h-6 rounded-full relative transition-colors ${!excludeFromGlobal ? 'bg-emerald-600 dark:bg-primary' : 'bg-gray-300 dark:bg-gray-700'}`}
                >
                  <div className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${!excludeFromGlobal ? 'translate-x-6' : ''}`} />
                </button>
              </div>
            </>
          )}

          {/* Installments Extra Fields */}
          {isInstallment && (
            <div className="flex flex-col gap-4 pt-2 animate-in fade-in slide-in-from-top-4 duration-300">
              <div className="flex flex-col sm:flex-row gap-4">
                <label className="flex flex-col flex-1 gap-2">
                  <span className="text-text-secondary dark:text-[#8faeb5] text-sm font-medium">Início Pagamento</span>
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary dark:text-[#8faeb5] text-xl pointer-events-none">event_upcoming</span>
                    <input
                      className="w-full bg-background-light dark:bg-background-dark rounded-lg h-12 pl-10 pr-4 text-base font-normal text-text-main dark:text-[#f0f5f2] border-none focus:ring-1 focus:ring-primary placeholder:text-text-secondary/50 appearance-none"
                      type="date"
                      style={{ colorScheme: 'light dark' }}
                      value={paymentStartDate}
                      onChange={(e) => setPaymentStartDate(e.target.value)}
                    />
                  </div>
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-text-secondary dark:text-[#8faeb5] text-sm font-medium">Quantidade de Parcelas</span>
                <div className="flex items-center justify-between bg-background-light dark:bg-background-dark rounded-lg p-2 border border-transparent focus-within:ring-1 focus-within:ring-primary">
                  <button
                    onClick={() => setInstallments(prev => Math.max(1, prev - 1))}
                    className="size-10 flex items-center justify-center rounded-md bg-surface-light dark:bg-surface-dark text-text-main dark:text-[#f0f5f2] shadow-sm hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                  >
                    <span className="material-symbols-outlined">remove</span>
                  </button>
                  <div className="flex flex-col items-center">
                    <span className="text-xl font-bold text-text-main dark:text-[#f0f5f2]">{installments}</span>
                    <span className="text-[10px] font-bold text-text-secondary dark:text-[#8faeb5] tracking-widest uppercase">Vez{installments > 1 ? 'es' : ''}</span>
                  </div>
                  <button
                    onClick={() => setInstallments(prev => Math.min(60, prev + 1))}
                    className="size-10 flex items-center justify-center rounded-md bg-primary text-white shadow-sm hover:bg-[#0be062] transition-colors"
                  >
                    <span className="material-symbols-outlined">add</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Save Button */}
          <button
            onClick={handleSave}
            disabled={loading}
            className={`w-full h-12 rounded-xl font-bold text-white text-base flex items-center justify-center gap-2 mt-2 transition-all shadow-lg ${
              transactionType === 'expense'
                ? 'bg-[#c0392b] hover:bg-[#a93226] shadow-[#c0392b]/25 focus:ring-2 focus:ring-[#c0392b]/50'
                : 'bg-primary hover:bg-[#1b7330] shadow-primary/25 focus:ring-2 focus:ring-primary/50'
            } disabled:opacity-60`}
          >
            {!loading && <span className="material-symbols-outlined text-[18px]">check</span>}
            {loading ? 'Salvando...' : `Adicionar ${transactionType === 'expense' ? 'Despesa' : 'Receita'}`}
          </button>
        </div>

        <div className="flex flex-col gap-4">
          {/* Placeholder for history - can be added later if needed */}
        </div>
      </main >
    </div >
  );
};

export default RegisterCost;