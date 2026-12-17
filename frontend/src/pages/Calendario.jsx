import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, FileText, FileCheck2, ShieldAlert, TrendingUp, Filter } from 'lucide-react';
import { notify } from '../utils/notify';

const MONTHS_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const EVENT_TYPES = {
  CONTRATO: { label: 'Contrato (Vencimento)', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.14)' },
  REAJUSTE: { label: 'Reajuste Contratual', color: '#0891b2', bg: 'rgba(8, 145, 178, 0.14)' },
  ITT: { label: 'Instrução (ITT)', color: '#7c3aed', bg: 'rgba(124, 58, 237, 0.14)' },
  DOCUMENTO: { label: 'CND / Documento', color: '#d97706', bg: 'rgba(217, 119, 6, 0.14)' },
  REVISAO: { label: 'Prazo Revisão Contratual', color: '#059669', bg: 'rgba(5, 150, 105, 0.14)' }
};

function toDateKey(dateVal) {
  if (!dateVal) return null;
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const Calendario = ({ userRole, userSector }) => {
  const now = new Date();
  const [currentYear, setCurrentYear] = useState(now.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(now.getMonth()); // 0..11
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDateKey, setSelectedDateKey] = useState(null);
  const [activeTypes, setActiveTypes] = useState({
    CONTRATO: true,
    REAJUSTE: true,
    ITT: true,
    DOCUMENTO: true,
    REVISAO: true
  });

  useEffect(() => {
    const fetchAll = async () => {
      setLoading(true);
      try {
        const params = userRole === 'GESTOR' && userSector ? `?setorId=${userSector}` : '';
        const [cRes, iRes, dRes, rRes] = await Promise.all([
          axios.get(`/api/contratos${params}`).catch(() => ({ data: [] })),
          axios.get(`/api/itts${params}`).catch(() => ({ data: [] })),
          axios.get(`/api/documentos${params}`).catch(() => ({ data: [] })),
          axios.get('/api/revisoes-contratuais').catch(() => ({ data: [] }))
        ]);

        const list = [];
        for (const c of (cRes.data || [])) {
          if (['ENCERRADO', 'RENOVADO'].includes(c.status)) continue;
          const k = toDateKey(c.data_vigencia_fim);
          if (k) {
            list.push({
              id: `c-${c.id}`,
              dateKey: k,
              type: 'CONTRATO',
              title: c.empresa,
              subtitle: `Setor: ${c.setor?.nome || '-'} • Status: ${c.status}`,
              status: c.status
            });
          }
          const rk = toDateKey(c.data_proximo_reajuste);
          if (rk) {
            list.push({
              id: `rj-${c.id}`,
              dateKey: rk,
              type: 'REAJUSTE',
              title: `Reajuste: ${c.empresa}`,
              subtitle: `Índice: ${c.indice_reajuste || 'Contratual'} • Setor: ${c.setor?.nome || '-'}`,
              status: c.status
            });
          }
        }

        for (const i of (iRes.data || [])) {
          if (['CANCELADO', 'REVISADO'].includes(i.status)) continue;
          const k = toDateKey(i.data_vigencia_fim);
          if (k) {
            list.push({
              id: `i-${i.id}`,
              dateKey: k,
              type: 'ITT',
              title: i.titulo,
              subtitle: `Setor: ${i.setor?.nome || '-'} • Status: ${i.status}`,
              status: i.status
            });
          }
        }

        for (const d of (dRes.data || [])) {
          if (['CANCELADO', 'RENOVADO'].includes(d.status)) continue;
          const k = toDateKey(d.data_vigencia_fim);
          if (k) {
            list.push({
              id: `d-${d.id}`,
              dateKey: k,
              type: 'DOCUMENTO',
              title: `${d.tipo}: ${d.titulo}`,
              subtitle: `Setor: ${d.setor?.nome || '-'} • Status: ${d.status}`,
              status: d.status
            });
          }
        }

        for (const r of (rRes.data || [])) {
          if (['PUBLICADO', 'CANCELADO'].includes(r.status)) continue;
          const k = toDateKey(r.prazo_limite);
          if (k) {
            list.push({
              id: `r-${r.id}`,
              dateKey: k,
              type: 'REVISAO',
              title: `${r.numero_processo} — ${r.contraparte}`,
              subtitle: `Etapa: ${r.status.replace(/_/g, ' ')}`,
              status: r.status
            });
          }
        }

        setEvents(list);
      } catch (err) {
        notify.error('Erro ao carregar agenda de vencimentos.');
      } finally {
        setLoading(false);
      }
    };

    fetchAll();
  }, [userRole, userSector]);

  const filteredEvents = useMemo(
    () => events.filter((e) => activeTypes[e.type]),
    [events, activeTypes]
  );

  const eventsByDate = useMemo(() => {
    const map = {};
    for (const ev of filteredEvents) {
      if (!map[ev.dateKey]) map[ev.dateKey] = [];
      map[ev.dateKey].push(ev);
    }
    return map;
  }, [filteredEvents]);

  const monthPrefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-`;
  const monthEvents = useMemo(
    () => filteredEvents.filter((e) => e.dateKey.startsWith(monthPrefix)).sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
    [filteredEvents, monthPrefix]
  );

  const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

  const calendarCells = [];
  for (let i = 0; i < firstDayOfMonth; i++) calendarCells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const key = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    calendarCells.push({ day, key });
  }

  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const goPrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear(y => y - 1);
    } else {
      setCurrentMonth(m => m - 1);
    }
    setSelectedDateKey(null);
  };

  const goNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear(y => y + 1);
    } else {
      setCurrentMonth(m => m + 1);
    }
    setSelectedDateKey(null);
  };

  const goToday = () => {
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
    setSelectedDateKey(todayKey);
  };

  const toggleType = (key) => {
    setActiveTypes(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const detailEvents = selectedDateKey ? (eventsByDate[selectedDateKey] || []) : monthEvents;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingBottom: '40px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '10px', margin: 0 }}>
            <CalendarIcon size={26} color="var(--primary)" /> Calendário Unificado de Vencimentos
          </h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '6px', marginBottom: 0 }}>
            Visualize vencimentos de Contratos, Reajustes, ITTs, CNDs/Documentos e Prazos de Elaboração/Revisão Contratual.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={goPrevMonth}
            style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'var(--panel-bg)', color: 'var(--text-main)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
          >
            <ChevronLeft size={18} />
          </button>
          <div style={{ minWidth: '175px', textAlign: 'center', fontWeight: 700, fontSize: '1.05rem' }}>
            {MONTHS_PT[currentMonth]} {currentYear}
          </div>
          <button
            type="button"
            onClick={goNextMonth}
            style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'var(--panel-bg)', color: 'var(--text-main)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
          >
            <ChevronRight size={18} />
          </button>
          <button
            type="button"
            onClick={goToday}
            style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 600, cursor: 'pointer', marginLeft: '4px' }}
          >
            Hoje
          </button>
        </div>
      </header>

      {/* Filtros por tipo */}
      <div className="glass-card" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>
          <Filter size={15} /> Exibir:
        </span>
        {Object.entries(EVENT_TYPES).map(([key, meta]) => {
          const active = activeTypes[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => toggleType(key)}
              style={{
                padding: '6px 12px',
                borderRadius: '999px',
                border: `1px solid ${active ? meta.color : 'var(--panel-border)'}`,
                background: active ? meta.bg : 'transparent',
                color: active ? meta.color : 'var(--text-muted)',
                fontWeight: 600,
                fontSize: '0.82rem',
                cursor: 'pointer',
                opacity: active ? 1 : 0.6
              }}
            >
              ● {meta.label}
            </button>
          );
        })}
      </div>

      {/* Grade do Calendário */}
      <div className="glass-card" style={{ padding: '18px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>Carregando eventos...</div>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '6px', marginBottom: '8px' }}>
              {WEEKDAYS_PT.map(w => (
                <div key={w} style={{ textAlign: 'center', fontWeight: 700, fontSize: '0.82rem', color: 'var(--text-muted)', padding: '6px 0' }}>
                  {w}
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '6px' }}>
              {calendarCells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} style={{ minHeight: '92px', borderRadius: '8px', background: 'rgba(0,0,0,0.02)' }} />;
                }
                const dayEvs = eventsByDate[cell.key] || [];
                const isToday = cell.key === todayKey;
                const isSelected = cell.key === selectedDateKey;

                return (
                  <div
                    key={cell.key}
                    onClick={() => setSelectedDateKey(isSelected ? null : cell.key)}
                    style={{
                      minHeight: '92px',
                      padding: '8px',
                      borderRadius: '8px',
                      border: isSelected
                        ? '2px solid var(--primary)'
                        : isToday
                          ? '2px solid #10b981'
                          : '1px solid var(--panel-border)',
                      background: isSelected ? 'rgba(37, 99, 235, 0.08)' : 'rgba(0,0,0,0.03)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      overflow: 'hidden'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: isToday ? 800 : 600, fontSize: '0.86rem', color: isToday ? '#10b981' : 'var(--text-main)' }}>
                        {cell.day}
                      </span>
                      {dayEvs.length > 0 && (
                        <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '1px 6px', borderRadius: '999px', background: 'var(--primary)', color: '#fff' }}>
                          {dayEvs.length}
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', overflow: 'hidden' }}>
                      {dayEvs.slice(0, 3).map((ev) => {
                        const meta = EVENT_TYPES[ev.type];
                        return (
                          <div
                            key={ev.id}
                            title={`${meta.label}: ${ev.title}`}
                            style={{
                              fontSize: '0.71rem',
                              fontWeight: 600,
                              padding: '2px 5px',
                              borderRadius: '4px',
                              background: meta.bg,
                              color: meta.color,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {ev.title}
                          </div>
                        );
                      })}
                      {dayEvs.length > 3 && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                          +{dayEvs.length - 3} mais...
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Lista de Detalhes do Dia ou do Mês */}
      <div className="glass-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem' }}>
            {selectedDateKey
              ? `Eventos em ${selectedDateKey.split('-').reverse().join('/')} (${detailEvents.length})`
              : `Todos os eventos de ${MONTHS_PT[currentMonth]} / ${currentYear} (${detailEvents.length})`}
          </h3>
          {selectedDateKey && (
            <button
              type="button"
              onClick={() => setSelectedDateKey(null)}
              style={{ background: 'transparent', border: '1px solid var(--panel-border)', borderRadius: '6px', padding: '5px 10px', color: 'var(--text-main)', cursor: 'pointer', fontSize: '0.82rem' }}
            >
              Ver mês inteiro
            </button>
          )}
        </div>

        {detailEvents.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.9rem' }}>
            Nenhum vencimento ou prazo registrado para este período.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {detailEvents.map((ev) => {
              const meta = EVENT_TYPES[ev.type];
              return (
                <div
                  key={ev.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid var(--panel-border)',
                    borderLeft: `4px solid ${meta.color}`,
                    background: 'rgba(0,0,0,0.03)',
                    flexWrap: 'wrap'
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.94rem' }}>{ev.title}</div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '2px' }}>{ev.subtitle}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: meta.bg, color: meta.color }}>
                      {meta.label}
                    </span>
                    <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-main)' }}>
                      {ev.dateKey.split('-').reverse().join('/')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default Calendario;
