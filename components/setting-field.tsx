import type { ChangeEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Language } from '@/lib/translations';
import { translate } from '@/lib/translations';
import { fieldKey, type OptionDefinition } from '@/lib/options';

export type SettingValue = string | boolean;
export type Settings = Record<string, SettingValue>;
export type FieldError = { key?: string; raw?: string };

type Props = {
  field: OptionDefinition;
  settings: Settings;
  errors: Record<string, FieldError>;
  language: Language;
  disabled: boolean;
  onChange: (key: string, value: SettingValue) => void;
};

const inputClass = 'mt-1 w-full min-w-0 rounded-xl border border-[#cbd4cc] bg-white px-3 py-2.5 text-[13px] text-[#202722] shadow-sm shadow-black/[0.02] transition focus:border-[#167b66] focus:outline-none disabled:cursor-not-allowed disabled:bg-[#f2f4f1] disabled:text-[#758078]';

export function SettingField({ field, settings, errors, language, disabled, onChange }: Props) {
  const key = fieldKey(field);
  const id = `field-${key.replace(/[^a-z0-9]/gi, '')}`;
  const error = errors[key];
  const errorText = error?.raw ?? (error?.key ? translate(error.key, language) : '');
  const hint = field.hint ? translate(field.hint, language) : '';
  const describedBy = [hint ? `${id}-hint` : '', errorText ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  const invalidProps = {
    ...(errorText ? { 'aria-invalid': true as const } : {}),
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
  };
  const value = typeof settings[key] === 'string' ? settings[key] as string : '';
  const label = translate(field.label, language);
  const volume = field.flag === '-vol'
    ? Math.max(0, Math.min(1, Number.isFinite(Number(value)) ? Number(value) : 1))
    : 0;
  const volumePercent = Math.round(volume * 100);

  const select = (options: readonly (readonly [string, string])[], valueKey = key) => (
    <div className="relative">
      <select
        id={id}
        className={`${inputClass} appearance-none pr-9`}
        value={typeof settings[valueKey] === 'string' ? settings[valueKey] as string : ''}
        disabled={disabled}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => onChange(valueKey, event.target.value)}
        {...invalidProps}
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={`${optionValue}-${optionLabel}`} value={optionValue}>{translate(optionLabel, language)}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#77817a]" aria-hidden="true" />
    </div>
  );

  let control;
  if (field.type === 'check') {
    control = (
      <label className="flex min-h-10 cursor-pointer items-start gap-3 rounded-xl border border-transparent px-2 py-2 text-[13px] font-medium text-[#37433c] transition hover:bg-[#f5f7f4] has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
        <input
          id={id}
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 accent-[#167b66]"
          checked={settings[key] === true}
          disabled={disabled}
          onChange={(event) => onChange(key, event.target.checked)}
          {...invalidProps}
        />
        <span>{label}</span>
      </label>
    );
  } else if (field.type === 'optional' || field.type === 'optional-password') {
    const enabledKey = `enabled:${key}`;
    const enabled = settings[enabledKey] === true;
    control = (
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <input
          type="checkbox"
          aria-label={language === 'en' ? `Enable option: ${label}` : `เปิดตัวเลือก ${label}`}
          className="size-4 accent-[#167b66]"
          checked={enabled}
          disabled={disabled}
          onChange={(event) => onChange(enabledKey, event.target.checked)}
        />
        <input
          id={id}
          type={field.type === 'optional-password' ? 'password' : 'text'}
          autoComplete={field.type === 'optional-password' ? 'new-password' : undefined}
          className={inputClass.replace('mt-1', 'mt-0')}
          placeholder={field.type === 'optional-password' ? translate('ไม่บันทึกรหัสผ่าน', language) : field.placeholder ? translate(field.placeholder, language) : translate('ค่าไม่บังคับ', language)}
          value={value}
          disabled={disabled || !enabled}
          onChange={(event) => onChange(key, event.target.value)}
          {...invalidProps}
        />
      </div>
    );
  } else if (field.type === 'optional-select' || field.type === 'select' || field.type === 'debug-select') {
    control = select(field.options ?? []);
  } else if (field.type === 'delay-input') {
    control = (
      <input
        id={id}
        type="number"
        step="any"
        className={inputClass}
        placeholder={field.placeholder ? translate(field.placeholder, language) : undefined}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(key, event.target.value)}
        {...invalidProps}
      />
    );
  } else if (field.type === 'port') {
    const customKey = `port:${key}`;
    control = (
      <div className="space-y-2">
        {select([['', 'ค่าเริ่มต้น'], ['legacy', 'พอร์ตแบบเก่า'], ['custom', 'กำหนดเอง']])}
        {settings[key] === 'custom' && (
          <input
            type="text"
            aria-label={language === 'en' ? 'Custom port values' : 'ระบุพอร์ต'}
            className={inputClass.replace('mt-1', 'mt-0')}
            placeholder={translate('เช่น tcp 7000 หรือ 7100,7101', language)}
            value={typeof settings[customKey] === 'string' ? settings[customKey] as string : ''}
            disabled={disabled}
            onChange={(event) => onChange(customKey, event.target.value)}
          />
        )}
      </div>
    );
  } else if (field.type === 'dump') {
    const countKey = `count:${key}`;
    control = (
      <div className="grid grid-cols-[minmax(92px,.65fr)_minmax(0,1.35fr)] gap-2">
        <input
          type="number"
          min="1"
          aria-label={translate('จำนวนเฟรม', language)}
          className={inputClass.replace('mt-1', 'mt-0')}
          placeholder={translate('จำนวนเฟรม', language)}
          value={typeof settings[countKey] === 'string' ? settings[countKey] as string : ''}
          disabled={disabled}
          onChange={(event) => onChange(countKey, event.target.value)}
        />
        <input
          id={id}
          type="text"
          className={inputClass.replace('mt-1', 'mt-0')}
          placeholder={translate(field.flag === '-vdmp' ? 'ชื่อไฟล์ (videodump)' : 'ชื่อไฟล์ (audiodump)', language)}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(key, event.target.value)}
          {...invalidProps}
        />
      </div>
    );
  } else if (field.type === 'textarea') {
    control = (
      <textarea
        id={id}
        rows={3}
        className={`${inputClass} resize-y`}
        placeholder={translate('เว้นว่างถ้าไม่ใช้', language)}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(key, event.target.value)}
        {...invalidProps}
      />
    );
  } else if (field.flag === '-vol') {
    control = (
      <div>
        <input
          id={id}
          type="range"
          min="0"
          max="100"
          step="1"
          className="h-8 w-full cursor-pointer accent-[#167b66] disabled:cursor-not-allowed"
          value={volumePercent}
          aria-label={label}
          aria-valuetext={`${volumePercent}%`}
          disabled={disabled}
          onChange={(event) => onChange(key, String(Number(event.target.value) / 100))}
          {...invalidProps}
        />
        <div className="-mt-1 flex justify-between text-[10px] font-medium tabular-nums text-[#87918a]" aria-hidden="true">
          <span>0%</span><span>100%</span>
        </div>
      </div>
    );
  } else {
    control = (
      <input
        id={id}
        type={field.type === 'number' ? 'number' : 'text'}
        className={inputClass}
        placeholder={field.placeholder ? translate(field.placeholder, language) : undefined}
        min={field.min}
        max={field.max}
        step={field.step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(key, event.target.value)}
        {...invalidProps}
      />
    );
  }

  return (
    <div className={`min-w-0 ${field.type === 'textarea' || field.type === 'multi' ? 'sm:col-span-2' : ''}`}>
      {field.type !== 'check' && (
        <div className={`mb-1 flex items-center ${field.flag === '-vol' ? 'justify-between' : ''}`}>
          <label htmlFor={id} className="block text-[12px] font-semibold leading-5 text-[#36433b]">{label}</label>
          {field.flag === '-vol' && <output htmlFor={id} className="font-mono text-[12px] font-bold tabular-nums text-[#167b66]">{volumePercent}%</output>}
        </div>
      )}
      {control}
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-[11px] leading-[1.45] text-[#707c74]">{hint}</p>}
      {errorText && <p id={`${id}-error`} role="status" className="mt-1.5 text-[11px] font-medium leading-[1.45] text-[#a53c35]">{errorText}</p>}
    </div>
  );
}
