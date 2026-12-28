import React from 'react';
import { useAuth } from '../src/contexts/AuthContext';

interface DocumentPrintHeaderProps {
  title: string;
  docNumber?: string;
  dateLabel?: string;
  dark?: boolean;
}

export const DocumentPrintHeader: React.FC<DocumentPrintHeaderProps> = ({
  title,
  docNumber,
  dateLabel,
  dark = false
}) => {
  const { organization, settings } = useAuth();
  const displayName = settings?.tradeName || settings?.displayName || organization?.displayName || 'Oficina';
  const legalName = settings?.legalName || organization?.legalName || '';
  const cnpj = settings?.cnpj || organization?.cnpj || '';
  const ie = settings?.ie || '';
  const phone = settings?.whatsapp || settings?.phone || '';
  const email = settings?.email || '';
  const address = settings?.address || '';
  const cityState = settings?.cityState || '';
  const logoUrl = settings?.logoUrl || '';
  const primaryColor = settings?.primaryColor || '#4f46e5';
  const headerNote = settings?.documentHeader || '';

  return (
    <div
      className={`rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
        dark ? 'bg-zinc-950 border-white/10 text-white' : 'bg-white border-zinc-200 text-zinc-900'
      }`}
      style={{ borderTopWidth: '4px', borderTopColor: primaryColor }}
    >
      <div className="flex items-start gap-4 min-w-0">
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={displayName}
            className="w-16 h-16 rounded-xl object-contain border border-zinc-500/20 bg-white p-1 shrink-0"
          />
        ) : (
          <div
            className="w-14 h-14 rounded-xl flex items-center justify-center text-white font-black text-lg shrink-0"
            style={{ backgroundColor: primaryColor }}
          >
            {displayName.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-lg font-black uppercase tracking-tight leading-tight">{displayName}</h2>
          {legalName && legalName !== displayName && (
            <p className={`text-[11px] font-medium ${dark ? 'text-zinc-400' : 'text-zinc-600'}`}>
              {legalName}
            </p>
          )}
          <div className={`text-[10px] font-mono flex flex-wrap gap-x-3 gap-y-0.5 ${dark ? 'text-zinc-400' : 'text-zinc-600'}`}>
            {cnpj && <span>CNPJ: {cnpj}</span>}
            {ie && <span>IE: {ie}</span>}
            {phone && <span>Tel/Whats: {phone}</span>}
            {email && <span>{email}</span>}
          </div>
          {(address || cityState) && (
            <p className={`text-[10px] ${dark ? 'text-zinc-500' : 'text-zinc-500'}`}>
              {[address, !address.includes(cityState) ? cityState : ''].filter(Boolean).join(' • ')}
            </p>
          )}
          {headerNote && (
            <p className={`text-[10px] italic pt-0.5 ${dark ? 'text-zinc-400' : 'text-zinc-500'}`}>
              {headerNote}
            </p>
          )}
        </div>
      </div>

      <div className="sm:text-right shrink-0 space-y-1">
        <p
          className="text-[11px] font-black uppercase tracking-widest"
          style={{ color: primaryColor }}
        >
          {title}
        </p>
        {docNumber && (
          <p className={`text-xl font-black font-mono ${dark ? 'text-white' : 'text-zinc-900'}`}>
            {docNumber}
          </p>
        )}
        {dateLabel && (
          <p className={`text-[10px] font-mono ${dark ? 'text-zinc-400' : 'text-zinc-500'}`}>
            {dateLabel}
          </p>
        )}
      </div>
    </div>
  );
};

export const DocumentPrintFooter: React.FC<{ dark?: boolean }> = ({ dark = false }) => {
  const { organization, settings } = useAuth();
  const displayName = settings?.tradeName || settings?.displayName || organization?.displayName || 'Oficina';
  const footerText =
    settings?.documentFooter || `Obrigado pela preferência! • ${displayName}`;
  const contact = settings?.documentContact || settings?.whatsapp || settings?.phone || '';

  return (
    <div
      className={`pt-3 mt-4 border-t text-center text-[10px] space-y-0.5 ${
        dark ? 'border-white/10 text-zinc-400' : 'border-zinc-200 text-zinc-600'
      }`}
    >
      <p className="font-semibold">{footerText}</p>
      {contact && <p className="font-mono">{contact}</p>}
      <p className="text-[9px] uppercase tracking-wider opacity-75 pt-0.5">
        Documento interno — sem validade de Nota Fiscal Eletrônica (NF-e / NFS-e)
      </p>
    </div>
  );
};

export default DocumentPrintHeader;
