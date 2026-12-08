import React from 'react';
import { ClassIdentity } from '../types/gradebook';

interface PrintHeaderProps {
  identity: ClassIdentity;
  reportTitle: string;
}

export const PrintHeader: React.FC<PrintHeaderProps> = ({ identity, reportTitle }) => {
  return (
    <div className="hidden print:block mb-4 border-b-2 border-black pb-3">
      <h1 className="text-lg font-bold uppercase tracking-wide">{reportTitle}</h1>
      <div className="mt-1 grid grid-cols-2 gap-x-8 text-xs">
        <div>
          <span className="font-semibold">Sekolah:</span> {identity.schoolName}
        </div>
        <div>
          <span className="font-semibold">Kelas / Semester:</span> {identity.classSemester}
        </div>
        <div>
          <span className="font-semibold">Guru:</span> {identity.teacherName}
        </div>
        <div>
          <span className="font-semibold">Tahun Pelajaran:</span> {identity.academicYear}
        </div>
      </div>
    </div>
  );
};

interface PrintSignatureProps {
  identity: ClassIdentity;
}

export const PrintSignature: React.FC<PrintSignatureProps> = ({ identity }) => {
  return (
    <div className="hidden print:flex justify-between items-start mt-8 px-6 text-xs">
      <div className="text-center">
        <p>Mengetahui,</p>
        <p>Kepala Sekolah</p>
        <div className="h-14" />
        <p className="font-semibold underline">
          {identity.principalName?.trim() || '........................................'}
        </p>
        {identity.principalNip?.trim() && <p>NIP. {identity.principalNip}</p>}
      </div>
      <div className="text-center">
        <p>Guru Kelas / Mata Pelajaran</p>
        <p>{identity.classSemester}</p>
        <div className="h-14" />
        <p className="font-semibold underline">{identity.teacherName}</p>
        {identity.teacherNip?.trim() && <p>NIP. {identity.teacherNip}</p>}
      </div>
    </div>
  );
};
