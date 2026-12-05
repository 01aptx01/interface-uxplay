'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Airplay,
  BookmarkPlus,
  Check,
  ChevronDown,
  CircleAlert,
  LoaderCircle,
  Play,
  Save,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { SettingField, type FieldError, type Settings, type SettingValue } from '@/components/setting-field';
import { fieldKey, optionGroups, type OptionDefinition, type OptionGroup } from '@/lib/options';
import { translate, type Language } from '@/lib/translations';

type CliEntry = { flag: string; values: string[] };
type SavedPreset = { id: string; name: string; entries: CliEntry[] };
type Notice = { key?: string; raw?: string; tone?: 'error' | 'success' };
type ApiError = {
  error?: string | ApiError | null;
  error_code?: string;
  phase?: string;
  exit_code?: number | null;
  details?: string;
  field_errors?: Array<{ flag: string; message: string }>;
};

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? '').replace(/\/$/, '');
const PRESET_KEY = 'uxplay-presets-v1';
const LANGUAGE_KEY = 'uxplay-language';
const SECRET_FLAGS = new Set(['-pin', '-pw']);
const QUALITY_FLAGS = new Set(['-s', '-h265', '-fps', '-vsync']);

const builtInPresets: Record<string, { label: string; message: string; entries: CliEntry[] }> = {
  recommended: {
    label: 'แนะนำ · สมดุลชัดและลื่น',
    message: 'ใช้ค่าความละเอียด 1080p60 ที่แนะนำแล้ว',
    entries: [{ flag: '-s', values: ['1920x1080@60'] }, { flag: '-fps', values: ['60'] }],
  },
  clarity: {
    label: 'คมชัดสูงสุด · 4K / H.265',
    message: 'ใช้ค่าความละเอียด 4K/H.265 แล้ว',
    entries: [{ flag: '-s', values: ['3840x2160@60'] }, { flag: '-h265', values: [] }, { flag: '-fps', values: ['60'] }],
  },
  smooth: {
    label: 'ลื่นไหลสูงสุด · ลดภาระเครื่อง',
    message: 'ใช้ค่าความละเอียด 720p60 เพื่อความลื่นไหลแล้ว',
    entries: [{ flag: '-s', values: ['1280x720@60'] }, { flag: '-fps', values: ['60'] }],
  },
};

const allFields = optionGroups.flatMap((group) => group.fields);
const volumeField = allFields.find((field) => field.flag === '-vol');

function createInitialSettings(): Settings {
  const initial: Settings = {};
  for (const field of allFields) {
    const key = fieldKey(field);
    initial[key] = field.type === 'check' ? false : field.value ?? '';
    if (field.type === 'optional' || field.type === 'optional-password') initial[`enabled:${key}`] = false;
    if (field.type === 'port') initial[`port:${key}`] = '';
    if (field.type === 'dump') initial[`count:${key}`] = '';
  }
  return initial;
}

function safePresetEntries(entries: unknown): CliEntry[] {
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((entry): entry is { flag: string; values: unknown[] } =>
      Boolean(entry) && typeof entry === 'object' &&
      typeof (entry as { flag?: unknown }).flag === 'string' &&
      !SECRET_FLAGS.has((entry as { flag: string }).flag) &&
      Array.isArray((entry as { values?: unknown }).values))
    .map((entry) => ({ flag: entry.flag, values: entry.values.map(String) }));
}

function readSavedPresets(): SavedPreset[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(PRESET_KEY) ?? '[]');
    if (!Array.isArray(saved)) return [];
    return saved.filter((item): item is SavedPreset =>
      Boolean(item) && typeof item === 'object' &&
      typeof (item as { id?: unknown }).id === 'string' &&
      typeof (item as { name?: unknown }).name === 'string' &&
      Array.isArray((item as { entries?: unknown }).entries))
      .map((item) => ({ id: item.id, name: item.name.slice(0, 40), entries: safePresetEntries(item.entries) }));
  } catch {
    return [];
  }
}

function entriesFromSettings(settings: Settings): CliEntry[] {
  const entries: CliEntry[] = [];
  for (const field of allFields) {
    const key = fieldKey(field);
    const value = typeof settings[key] === 'string' ? (settings[key] as string).trim() : '';
    let values: string[] | null = null;

    if (field.type === 'delay-input') continue;
    if (field.type === 'check') {
      if (settings[key] === true) values = [];
      else continue;
    } else if (field.type === 'optional' || field.type === 'optional-password') {
      if (settings[`enabled:${key}`] !== true) continue;
      values = value ? [value] : [];
    } else if (field.type === 'port') {
      if (settings[key] !== 'legacy' && settings[key] !== 'custom') continue;
      if (settings[key] === 'legacy') values = [];
      else {
        const custom = String(settings[`port:${key}`] ?? '').trim();
        if (!custom) continue;
        values = custom.split(/\s+/);
      }
    } else if (field.type === 'multi') {
      if (!value) continue;
      value.split(',').map((part) => part.trim()).filter(Boolean)
        .forEach((part) => entries.push({ flag: field.flag, values: [part] }));
      continue;
    } else if (field.type === 'dump') {
      const count = String(settings[`count:${key}`] ?? '').trim();
      if (count) values = [count];
      if (value) {
        if (!count) values = ['255'];
        values = [...(values ?? []), value];
      }
      if (!values) continue;
    } else if (field.type === 'select' || field.type === 'debug-select' || field.type === 'optional-select') {
      if (!value) continue;
      if (field.flag === '-vsync' && value === 'delay') {
        const delay = String(settings['vsync-delay'] ?? '').trim();
        if (!delay) continue;
        values = [delay];
      } else if (field.flag === '-srgb') values = value === 'yes' ? [] : [value];
      else if (field.flag === '-d') values = value === 'debug' ? [] : [value];
      else values = value === 'flag' ? [] : [value];
    } else {
      if (!value) continue;
      values = value === 'flag' ? [] : [value];
    }

    if (values) entries.push({ flag: field.flag, values });
  }
  return entries;
}

function applyEntries(settings: Settings, entries: CliEntry[], replace = false): Settings {
  const next = replace ? createInitialSettings() : { ...settings };
  const grouped = new Map<string, CliEntry[]>();
  safePresetEntries(entries).forEach((entry) => grouped.set(entry.flag, [...(grouped.get(entry.flag) ?? []), entry]));

  for (const [flag, items] of grouped) {
    const fields = allFields.filter((field) => field.flag === flag && field.type !== 'delay-input');
    if (!fields.length) continue;
    if (fields[0].type === 'multi') {
      next[fieldKey(fields[0])] = items.flatMap((item) => item.values).join(',');
      continue;
    }

    fields.forEach((field, index) => {
      const key = fieldKey(field);
      const values = items[index]?.values ?? [];
      const value = values[0] ?? '';
      if (field.type === 'check') next[key] = true;
      else if (field.type === 'optional' || field.type === 'optional-password') {
        next[`enabled:${key}`] = true;
        next[key] = value;
      } else if (field.type === 'port') {
        next[key] = values.length ? 'custom' : 'legacy';
        next[`port:${key}`] = values.join(' ');
      } else if (field.type === 'dump') {
        if (values.length === 1) {
          next[`count:${key}`] = values[0];
          next[key] = '';
        } else if (values.length > 1) {
          next[`count:${key}`] = values[0];
          next[key] = values.slice(1).join(' ');
        }
      } else if (flag === '-vsync') {
        if (value === 'no') next[key] = 'no';
        else if (values.length) {
          next[key] = 'delay';
          next['vsync-delay'] = value;
        }
      } else if (flag === '-srgb') next[key] = value === 'no' ? 'no' : 'yes';
      else if (flag === '-d') next[key] = value === '1' ? '1' : 'debug';
      else if (values.length === 0 && field.options?.some(([option]) => option === 'flag')) next[key] = 'flag';
      else next[key] = values.join(' ');
    });
  }
  return next;
}

function validateSettings(settings: Settings, platform: string): Record<string, FieldError> {
  const errors: Record<string, FieldError> = {};
  const add = (flag: string, key: string) => { errors[flag] = { key }; };
  const get = (flag: string) => settings[flag];
  if (platform === 'darwin') {
    if (get('-fs') === true) add('-fs', 'ใช้ไม่ได้บน macOS: ตัวเลือกเต็มจอรองรับเฉพาะ X11, Wayland, VAAPI, D3D หรือ KMS');
    if (get('-v4l2') === true) add('-v4l2', 'ใช้ไม่ได้บน macOS: Video4Linux2 รองรับเฉพาะ Linux');
    if (get('-bt709') === true) add('-bt709', 'ไม่รองรับบน Mac: ตัวเลือกนี้ใช้กับ Raspberry Pi ที่ใช้ Video4Linux2');
    if (String(get('-rpi') ?? '').trim()) add('-rpi', 'โปรไฟล์นี้ใช้สำหรับ Raspberry Pi เท่านั้น');
  }

  const pin = String(get('-pin') ?? '').trim();
  if (get('enabled:-pin') === true && pin && !/^\d{4}$/.test(pin)) add('-pin', 'PIN ต้องเป็นตัวเลข 4 หลัก');

  const resolution = String(get('-s') ?? '').trim();
  if (resolution) {
    const match = resolution.match(/^(\d{1,5})x(\d{1,5})(?:@(\d{1,3}(?:\.\d+)?))?$/i);
    if (!match || Number(match[1]) < 1 || Number(match[2]) < 1 || (match[3] !== undefined && Number(match[3]) <= 0)) {
      add('-s', 'รูปแบบความละเอียดไม่ถูกต้อง ใช้เช่น 1920x1080@60');
    }
  }

  if (get('-p') === 'custom') {
    const raw = String(get('port:-p') ?? '').trim();
    const prefixed = raw.match(/^(tcp|udp)\s+(\d{1,5})$/i);
    const ports = prefixed ? [prefixed[2]] : /^\d{1,5}(?:,\d{1,5}){0,2}$/.test(raw) ? raw.split(',') : [];
    if (!ports.length || ports.some((port) => Number(port) < 1024 || Number(port) > 65535)) {
      add('-p', 'พอร์ตต้องอยู่ระหว่าง 1024 ถึง 65535 และใส่รูปแบบ tcp 7000 หรือ 7100,7101');
    }
  }

  if (get('-vsync') === 'delay') {
    const delay = String(get('vsync-delay') ?? '').trim();
    if (!delay || !Number.isFinite(Number(delay))) add('-vsync', 'ใส่ดีเลย์เสียงเป็นตัวเลขเมื่อเลือกกำหนดดีเลย์');
  }
  const volume = String(get('-vol') ?? '').trim();
  if (volume && (!Number.isFinite(Number(volume)) || Number(volume) < 0 || Number(volume) > 1)) add('-vol', 'ระดับเสียงต้องอยู่ระหว่าง 0 ถึง 1');
  const timeout = String(get('-reset') ?? '').trim();
  if (timeout && (!Number.isFinite(Number(timeout)) || Number(timeout) < 0)) add('-reset', 'เวลาหมดอายุต้องเป็น 0 หรือมากกว่า');
  return errors;
}

function serverFieldErrors(items: ApiError['field_errors']): Record<string, FieldError> {
  const errors: Record<string, FieldError> = {};
  for (const item of items ?? []) {
    const field = allFields.find((candidate) => candidate.flag === item.flag && candidate.type !== 'delay-input');
    if (field) errors[fieldKey(field)] = { raw: item.message };
  }
  return errors;
}

function formatApiError(data: ApiError | string | null | undefined, language: Language): string {
  if (typeof data === 'string') return data;
  if (!data) return translate('ทำรายการไม่สำเร็จ', language);
  if (data.error_code === 'uxplay_exit') {
    const prefix = translate(data.phase === 'start' ? 'UxPlay เริ่มไม่สำเร็จ' : 'UxPlay ปิดตัวลงโดยไม่คาดคิด', language);
    const code = Number.isInteger(data.exit_code) ? ` (${data.exit_code})` : '';
    return `${prefix}${code}${data.details ? `: ${data.details}` : ''}`;
  }
  if (data.error_code === 'uxplay_runtime') {
    return `${translate('UxPlay รายงานข้อผิดพลาด', language)}${data.details ? `: ${data.details}` : ''}`;
  }
  return typeof data.error === 'string' ? data.error : translate('ทำรายการไม่สำเร็จ', language);
}

type ConnectionState = 'checking' | 'connected' | 'disconnected';

function PresetPanel({
  language, selected, saved, name, busy, running, message, onSelect, onName, onApply, onSave, onDelete,
}: {
  language: Language;
  selected: string;
  saved: SavedPreset[];
  name: string;
  busy: boolean;
  running: boolean;
  message: Notice | null;
  onSelect: (value: string) => void;
  onName: (value: string) => void;
  onApply: () => void;
  onSave: () => void;
  onDelete: () => void;
}) {
  const messageText = message?.raw ?? (message?.key ? translate(message.key, language) : '');
  return (
    <section className="rounded-2xl border border-[#dce3dd] bg-white p-4 shadow-[0_10px_30px_-28px_rgba(21,52,38,.35)] sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-[#25332a]">
            <BookmarkPlus className="size-4 text-[#167b66]" aria-hidden="true" />
            {translate('พรีเซ็ตภาพ', language)}
          </div>
          <p className="mt-1 text-xs text-[#66706a]">{translate('เลือกค่าที่แนะนำ หรือบันทึกชุดค่าของคุณ', language)}</p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <label className="min-w-0 text-[11px] font-semibold text-[#39443d]">
          {translate('เลือกพรีเซ็ต', language)}
          <div className="relative mt-1">
            <select
              className="block min-h-10 w-full appearance-none rounded-xl border border-[#cbd4cc] bg-white px-3 pr-9 text-[13px] font-medium text-[#202722] shadow-sm shadow-black/[0.02] focus:border-[#167b66] focus:outline-none disabled:bg-[#f2f4f1]"
              value={selected}
              disabled={busy}
              onChange={(event) => onSelect(event.target.value)}
            >
              {Object.entries(builtInPresets).map(([id, preset]) => <option key={id} value={id}>{translate(preset.label, language)}</option>)}
              {saved.length > 0 && (
                <optgroup label={language === 'en' ? 'Saved presets' : 'พรีเซ็ตที่บันทึก'}>
                  {saved.map((preset) => <option key={preset.id} value={`custom:${preset.id}`}>{preset.name}</option>)}
                </optgroup>
              )}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#77817a]" aria-hidden="true" />
          </div>
        </label>
        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={onApply}
            disabled={busy || running}
            className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#167b66] px-4 text-[12px] font-bold text-white shadow-sm transition hover:bg-[#116552] disabled:cursor-not-allowed disabled:opacity-45 lg:flex-none"
          >
            <Check className="size-4" aria-hidden="true" />{translate('ใช้พรีเซ็ต', language)}
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={busy || !selected.startsWith('custom:')}
            aria-label={translate('ลบพรีเซ็ต', language)}
            title={translate('ลบพรีเซ็ต', language)}
            className="inline-flex min-h-10 w-10 items-center justify-center rounded-xl border border-[#e5d6d4] text-[#87524c] transition hover:bg-[#fcf6f5] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label className="min-w-0 flex-1 text-[11px] font-semibold text-[#39443d]">
          {translate('ชื่อพรีเซ็ตใหม่', language)}
          <input
            type="text"
            maxLength={40}
            className="mt-1 block min-h-10 w-full rounded-xl border border-[#cbd4cc] bg-white px-3 text-[13px] font-normal text-[#202722] shadow-sm shadow-black/[0.02] placeholder:text-[#939d95] focus:border-[#167b66] focus:outline-none disabled:bg-[#f2f4f1]"
            placeholder={translate('เช่น ดูหนัง หรือ ประชุม', language)}
            value={name}
            disabled={busy}
            onChange={(event) => onName(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); onSave(); } }}
          />
        </label>
        <button
          type="button"
          onClick={onSave}
          disabled={busy}
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#cbd4cc] px-4 text-[12px] font-bold text-[#364139] transition hover:bg-[#f4f7f3] disabled:cursor-not-allowed disabled:opacity-45 sm:mt-[18px]"
        >
          <Save className="size-4" aria-hidden="true" />{translate('บันทึกค่าปัจจุบัน', language)}
        </button>
      </div>

      <p className="mt-3 text-[11px] leading-[1.5] text-[#69756e]">
        {translate('พรีเซ็ตสำเร็จรูปปรับเฉพาะภาพ; พรีเซ็ตที่บันทึกจะเรียกคืนค่าทั้งหมด ยกเว้น PIN และรหัสผ่าน · ความละเอียดเป็นคำขอและผลจริงขึ้นกับเครื่องต้นทาง เครือข่าย และ H.265', language)}
      </p>
      {message && messageText && <p role="status" className={`mt-2 text-xs font-semibold ${message.tone === 'error' ? 'text-[#a53c35]' : 'text-[#167b66]'}`}>{messageText}</p>}
    </section>
  );
}

function OptionSection({
  group, index, open, language, settings, errors, disabled, onToggle, onChange,
}: {
  group: OptionGroup;
  index: number;
  open: boolean;
  language: Language;
  settings: Settings;
  errors: Record<string, FieldError>;
  disabled: boolean;
  onToggle: () => void;
  onChange: (key: string, value: SettingValue) => void;
}) {
  return (
    <section id={`section-${group.id}`} className="overflow-hidden rounded-2xl border border-[#dce3dd] bg-white shadow-[0_10px_28px_-28px_rgba(21,52,38,.35)] transition-colors hover:border-[#c4d2c6]">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left sm:px-5"
      >
        <span className="font-mono text-[10px] font-bold tracking-[.12em] text-[#167b66]">{String(index + 1).padStart(2, '0')}</span>
        <span className="text-[13px] font-bold text-[#27342c]">{translate(group.title, language)}</span>
        <ChevronDown className={`ml-auto size-4 text-[#77817a] transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <div className={`grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(.2,.7,.2,1)] ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`} aria-hidden={!open} inert={!open}>
        <div className="overflow-hidden">
          <div className="grid gap-x-4 gap-y-4 border-t border-[#e8ede8] px-4 py-4 sm:grid-cols-2 sm:px-5">
            {group.fields.filter((field) => field.flag !== '-vol').map((field) => (
              <SettingField
                key={fieldKey(field)}
                field={field}
                settings={settings}
                errors={errors}
                language={language}
                disabled={disabled}
                onChange={onChange}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function VolumePanel({
  field, language, settings, errors, disabled, onChange,
}: {
  field: OptionDefinition;
  language: Language;
  settings: Settings;
  errors: Record<string, FieldError>;
  disabled: boolean;
  onChange: (key: string, value: SettingValue) => void;
}) {
  return (
    <section className="rounded-2xl border border-[#dce3dd] bg-white p-4 shadow-[0_10px_30px_-28px_rgba(21,52,38,.35)] sm:p-5">
      <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[#25332a]">
        <Volume2 className="size-4 text-[#167b66]" aria-hidden="true" />
        {translate('เสียง UxPlay', language)}
      </div>
      <SettingField field={field} settings={settings} errors={errors} language={language} disabled={disabled} onChange={onChange} />
    </section>
  );
}

export function UxPlayControl() {
  const [language, setLanguage] = useState<Language>('th');
  const [settings, setSettings] = useState<Settings>(() => createInitialSettings());
  const [serverErrors, setServerErrors] = useState<Record<string, FieldError>>({});
  const [savedPresets, setSavedPresets] = useState<SavedPreset[]>([]);
  const [selectedPreset, setSelectedPreset] = useState('recommended');
  const [presetName, setPresetName] = useState('');
  const [presetMessage, setPresetMessage] = useState<Notice | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [running, setRunning] = useState<boolean | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('checking');
  const [platform, setPlatform] = useState('');
  const [busy, setBusy] = useState(false);
  const [openSections, setOpenSections] = useState<Set<string>>(() => new Set(['video']));
  const dismissServerError = useRef(false);
  const errors = { ...serverErrors, ...validateSettings(settings, platform) };

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE}/api/status`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Status unavailable');
      setConnection('connected');
      setRunning(Boolean(data.running));
      setPlatform(typeof data.platform === 'string' ? data.platform : '');
      if (data.error && !dismissServerError.current) {
        setNotice({ raw: formatApiError(data.error, language), tone: 'error' });
        setServerErrors(serverFieldErrors(data.field_errors));
      }
    } catch {
      setConnection('disconnected');
      setRunning(null);
      if (!dismissServerError.current) setNotice({ key: 'เชื่อมต่อไม่ได้ — เปิด Start UxPlay.command อีกครั้ง', tone: 'error' });
    }
  }, [language]);

  useEffect(() => {
    const storedLanguage = localStorage.getItem(LANGUAGE_KEY);
    if (storedLanguage === 'en' || storedLanguage === 'th') setLanguage(storedLanguage);
    setSavedPresets(readSavedPresets());
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 2000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const translatedNotice = notice?.raw ?? (notice?.key ? translate(notice.key, language) : '');
  const translatedPresetMessage = presetMessage?.raw ?? (presetMessage?.key ? translate(presetMessage.key, language) : '');
  const isRunning = running === true;
  const isDisabled = busy || isRunning;

  const changeSetting = (key: string, value: SettingValue) => {
    dismissServerError.current = true;
    setNotice(null);
    setPresetMessage(null);
    setServerErrors({});
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const handleLanguage = () => {
    const next = language === 'th' ? 'en' : 'th';
    localStorage.setItem(LANGUAGE_KEY, next);
    setLanguage(next);
  };

  const handleApplyPreset = () => {
    dismissServerError.current = true;
    setNotice(null);
    setPresetMessage(null);
    setServerErrors({});
    if (selectedPreset.startsWith('custom:')) {
      const preset = savedPresets.find((item) => `custom:${item.id}` === selectedPreset);
      if (!preset) {
        setPresetMessage({ key: 'พรีเซ็ตนี้บันทึกค่าไว้ไม่ถูกต้อง', tone: 'error' });
        return;
      }
      const next = applyEntries(settings, preset.entries, true);
      setSettings(next);
      setPresetMessage({ key: 'เรียกใช้พรีเซ็ตที่บันทึกแล้ว', tone: 'success' });
      return;
    }

    const preset = builtInPresets[selectedPreset as keyof typeof builtInPresets];
    if (!preset) return;
    const reset = { ...settings };
    for (const field of allFields) {
      if (QUALITY_FLAGS.has(field.flag) || field.type === 'delay-input') {
        const defaults = createInitialSettings();
        reset[fieldKey(field)] = defaults[fieldKey(field)];
      }
    }
    const next = applyEntries(reset, [...preset.entries]);
    setSettings(next);
    setPresetMessage({ key: preset.message, tone: 'success' });
  };

  const handleSavePreset = () => {
    const name = presetName.trim();
    if (!name) {
      setPresetMessage({ key: 'ใส่ชื่อพรีเซ็ตก่อนบันทึก', tone: 'error' });
      return;
    }
    if (savedPresets.some((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setPresetMessage({ key: 'มีพรีเซ็ตชื่อนี้อยู่แล้ว', tone: 'error' });
      return;
    }
    const entries = entriesFromSettings(settings).filter((entry) => !SECRET_FLAGS.has(entry.flag));
    const preset: SavedPreset = {
      id: globalThis.crypto?.randomUUID?.() ?? String(Date.now()),
      name: name.slice(0, 40),
      entries,
    };
    const next = [...savedPresets, preset];
    try {
      localStorage.setItem(PRESET_KEY, JSON.stringify(next));
      setSavedPresets(next);
      setSelectedPreset(`custom:${preset.id}`);
      setPresetName('');
      setPresetMessage({ key: 'บันทึกพรีเซ็ตแล้ว', tone: 'success' });
    } catch {
      setPresetMessage({ key: 'บันทึกพรีเซ็ตไม่ได้', tone: 'error' });
    }
  };

  const handleDeletePreset = () => {
    const id = selectedPreset.replace(/^custom:/, '');
    const preset = savedPresets.find((item) => item.id === id);
    if (!preset) return;
    const prompt = `${translate('ยืนยันลบพรีเซ็ตนี้หรือไม่', language)} “${preset.name}”?`;
    if (!window.confirm(prompt)) return;
    const next = savedPresets.filter((item) => item.id !== id);
    try {
      localStorage.setItem(PRESET_KEY, JSON.stringify(next));
      setSavedPresets(next);
      setSelectedPreset('recommended');
      setPresetMessage({ key: 'ลบพรีเซ็ตแล้ว', tone: 'success' });
    } catch {
      setPresetMessage({ key: 'บันทึกพรีเซ็ตไม่ได้', tone: 'error' });
    }
  };

  const handleAction = async (path: '/api/start' | '/api/stop', payload?: { options: CliEntry[] }) => {
    setBusy(true);
    setNotice(null);
    setServerErrors({});
    dismissServerError.current = false;
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload ?? {}),
      });
      const data: ApiError = await response.json();
      if (!response.ok) {
        setServerErrors(serverFieldErrors(data.field_errors));
        setNotice({ raw: formatApiError(data, language), tone: 'error' });
      }
    } catch {
      setNotice({ key: 'เชื่อมต่อไม่ได้ — เปิด Start UxPlay.command อีกครั้ง', tone: 'error' });
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  const handleStart = () => {
    const nextErrors = validateSettings(settings, platform);
    const errorKeys = Object.keys(nextErrors);
    if (errorKeys.length > 0) {
      setNotice({ key: 'แก้ค่าที่แจ้ง error ก่อนเริ่ม', tone: 'error' });
      const failedField = allFields.find((field) => errorKeys.includes(fieldKey(field)));
      if (failedField) {
        const group = optionGroups.find((item) => item.fields.includes(failedField));
        if (group) setOpenSections((current) => new Set(current).add(group.id));
        window.requestAnimationFrame(() => {
          const element = document.getElementById(`field-${fieldKey(failedField).replace(/[^a-z0-9]/gi, '')}`);
          element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          element?.focus({ preventScroll: true });
        });
      }
      return;
    }
    void handleAction('/api/start', { options: entriesFromSettings(settings) });
  };

  return (
    <main className="mx-auto w-full max-w-[1120px] px-4 pb-10 pt-5 sm:px-7 sm:pt-8 lg:px-10">
      <header className="flex items-center justify-between gap-4 border-b border-[#dfe5df] pb-4 sm:pb-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#e4f1eb] text-[#167b66] ring-1 ring-[#cfe3d8]">
            <Airplay className="size-5" strokeWidth={2.1} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[20px] font-bold tracking-[-.04em] text-[#202722] sm:text-[22px]">UxPlay</h1>
            <p className="truncate text-[12px] text-[#66706a] sm:text-[13px]">{translate('ตั้งค่าการรับภาพและเสียง AirPlay บน Mac', language)}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLanguage}
          aria-label={language === 'th' ? 'Switch language to English' : 'เปลี่ยนภาษาเป็นไทย'}
          className="min-h-9 rounded-xl border border-[#d6ded7] bg-white px-3 text-[11px] font-bold text-[#3c4941] transition hover:bg-[#f0f4f0]"
        >
          {language === 'th' ? 'EN' : 'ไทย'}
        </button>
      </header>

      <section className="mt-5 flex flex-col gap-3 rounded-2xl border border-[#dce3dd] bg-white p-4 shadow-[0_16px_38px_-35px_rgba(21,52,38,.45)] sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${connection === 'connected' && isRunning ? 'bg-[#16896f] shadow-[0_0_0_4px_#e6f4ed]' : connection === 'connected' ? 'bg-[#9aa49d]' : 'bg-[#d2a34e]'}`} />
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-[#27342c]">
              {connection === 'checking' ? translate('กำลังตรวจสอบ…', language)
                : connection === 'disconnected' ? translate('เชื่อมต่อไม่ได้ — เปิด Start UxPlay.command อีกครั้ง', language)
                  : translate(isRunning ? 'พร้อมรับ AirPlay' : 'หยุดอยู่', language)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#758078]">
              {connection === 'connected' && platform === 'darwin' ? (language === 'en' ? 'This Mac · loopback only' : 'Mac เครื่องนี้ · เชื่อมต่อเฉพาะในเครื่อง') : translate('หน้าควบคุมนี้เปิดให้ใช้เฉพาะบน Mac เครื่องนี้ • ค่าบางอย่างขึ้นกับอุปกรณ์ต้นทางหรือ GStreamer • iPhone และ Mac ต้องอยู่ Wi‑Fi เดียวกัน', language)}
            </p>
          </div>
        </div>
        <div className="flex gap-2 sm:shrink-0">
          <button
            type="button"
            onClick={handleStart}
            disabled={busy || isRunning || connection !== 'connected'}
            className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#167b66] px-4 text-[12px] font-bold text-white transition hover:bg-[#116552] disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Play className="size-4 fill-current" aria-hidden="true" />}
            {translate('เริ่มรับ AirPlay', language)}
          </button>
          <button
            type="button"
            onClick={() => void handleAction('/api/stop')}
            disabled={busy || !isRunning}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#cbd4cc] px-4 text-[12px] font-bold text-[#364139] transition hover:bg-[#f1f4f1] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Square className="size-3.5 fill-current" aria-hidden="true" />{translate('หยุด', language)}
          </button>
        </div>
      </section>

      {translatedNotice && (
        <div role="status" className="mt-3 flex gap-2 rounded-xl border border-[#f0d8d4] bg-[#fff8f7] px-3.5 py-3 text-xs font-medium leading-relaxed text-[#9d3a34]">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="whitespace-pre-wrap break-words">{translatedNotice}</p>
        </div>
      )}

      {volumeField && (
        <div className="mt-4">
          <VolumePanel
            field={volumeField}
            language={language}
            settings={settings}
            errors={errors}
            disabled={isDisabled}
            onChange={changeSetting}
          />
        </div>
      )}

      <div className="mt-4">
        <PresetPanel
          language={language}
          selected={selectedPreset}
          saved={savedPresets}
          name={presetName}
          busy={busy}
          running={isRunning}
          message={presetMessage}
          onSelect={(value) => { setSelectedPreset(value); setPresetMessage(null); }}
          onName={setPresetName}
          onApply={handleApplyPreset}
          onSave={handleSavePreset}
          onDelete={handleDeletePreset}
        />
      </div>

      <div className="mt-4 grid items-start gap-3 lg:grid-cols-2">
        {optionGroups.map((group, index) => (
          <OptionSection
            key={group.id}
            group={group}
            index={index}
            open={openSections.has(group.id)}
            language={language}
            settings={settings}
            errors={errors}
            disabled={isDisabled}
            onToggle={() => setOpenSections((current) => {
              const next = new Set(current);
              if (next.has(group.id)) next.delete(group.id);
              else next.add(group.id);
              return next;
            })}
            onChange={changeSetting}
          />
        ))}
      </div>

      <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#dfe5df] pt-3 text-[11px] leading-relaxed text-[#717c74]">
        <span>{translate('หน้าควบคุมนี้เปิดให้ใช้เฉพาะบน Mac เครื่องนี้ • ค่าบางอย่างขึ้นกับอุปกรณ์ต้นทางหรือ GStreamer • iPhone และ Mac ต้องอยู่ Wi‑Fi เดียวกัน', language)}</span>
        <span className="font-mono text-[10px] text-[#8b958d]">UxPlay Control</span>
      </footer>
    </main>
  );
}
