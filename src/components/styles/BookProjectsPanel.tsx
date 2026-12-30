import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { BookMarked, Trash2, Clock, Cloud, HardDrive, ChevronDown, ChevronUp } from 'lucide-react';
import {
  deleteBookProject,
  listBookProjects,
  listBookProjectVersions,
  type SavedBookProject,
  type SavedBookProjectVersion,
} from '../../utils/studioFirestoreStore';

interface BookProjectsPanelProps {
  cloudUser: User | null;
  activeProjectId: string | null;
  refreshKey?: number;
  onSelectProject: (project: SavedBookProject) => void;
  onNotify: (msg: string) => void;
}

const ACTION_LABELS: Record<SavedBookProjectVersion['actionKind'], string> = {
  created: 'إنشاء المشروع',
  chapters_updated: 'تحديث الفصول',
  style_applied: 'تطبيق ستايلات',
  book_factory_run: 'تشغيل مصنع الكتاب',
  proof_exported: 'تصدير إثبات PDF',
};

export const BookProjectsPanel: React.FC<BookProjectsPanelProps> = ({
  cloudUser,
  activeProjectId,
  refreshKey = 0,
  onSelectProject,
  onNotify,
}) => {
  const [projects, setProjects] = useState<SavedBookProject[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [versionsMap, setVersionsMap] = useState<Record<string, SavedBookProjectVersion[]>>({});

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    listBookProjects(cloudUser)
      .then((rows) => {
        if (active) setProjects(rows);
      })
      .catch(() => {
        if (active) setProjects([]);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cloudUser, refreshKey]);

  const handleToggleVersions = async (project: SavedBookProject) => {
    if (expandedId === project.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(project.id);
    if (!versionsMap[project.id]) {
      try {
        const list = await listBookProjectVersions(cloudUser, project);
        setVersionsMap((prev) => ({ ...prev, [project.id]: list }));
      } catch {
        setVersionsMap((prev) => ({ ...prev, [project.id]: [] }));
      }
    }
  };

  const handleDelete = async (project: SavedBookProject) => {
    try {
      await deleteBookProject(cloudUser, project);
      setProjects((prev) => prev.filter((p) => p.id !== project.id));
      onNotify(`تم حذف مشروع «${project.title}».`);
    } catch {
      onNotify('تعذر حذف المشروع حالياً.');
    }
  };

  return (
    <aside className="rounded-lg border border-[#E5E0D8] dark:border-[#2A2825] bg-white dark:bg-[#181715] p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2 border-b border-[#EFECE5] dark:border-[#262420] pb-2.5">
        <div className="flex items-center gap-2">
          <BookMarked className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" strokeWidth={1.5} />
          <h3 className="text-sm font-bold text-[#171614] dark:text-[#F2EFE9]">
            مشاريع الكتب المحفوظة
          </h3>
        </div>
        <span className="text-[11px] font-mono-code tabular-nums text-[#7D7568] dark:text-[#968F83]">
          {projects.length}
        </span>
      </div>

      <p className="text-[11px] text-[#6E675C] dark:text-[#968F83] leading-relaxed flex items-center gap-1.5">
        {cloudUser ? (
          <>
            <Cloud className="w-3.5 h-3.5 text-[#1B4D3E] dark:text-[#56A88B] shrink-0" strokeWidth={1.5} />
            <span>متزامن مع حسابك في السحابة مع سجل الإصدارات.</span>
          </>
        ) : (
          <>
            <HardDrive className="w-3.5 h-3.5 text-[#7D7568] shrink-0" strokeWidth={1.5} />
            <span>محفوظ محلياً. سجّل الدخول لمزامنة مشاريعك عبر الأجهزة.</span>
          </>
        )}
      </p>

      {isLoading ? (
        <p className="text-xs text-[#7D7568] py-6 text-center">جارٍ تحميل المشاريع...</p>
      ) : projects.length === 0 ? (
        <div className="rounded-md border border-dashed border-[#DDD7CD] dark:border-[#2E2C28] bg-[#FAF8F4] dark:bg-[#141311] py-7 px-4 text-center space-y-1">
          <p className="text-xs font-semibold text-[#4A453E] dark:text-[#C5BEB2]">
            لا توجد مشاريع كتب محفوظة بعد
          </p>
          <p className="text-[11px] text-[#7D7568] dark:text-[#968F83]">
            شغّل مصنع الكتاب أو اضغط «حفظ كمشروع كتاب» لتتبع الإصدارات.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {projects.map((project) => {
            const isActive = project.id === activeProjectId;
            const isExpanded = expandedId === project.id;
            const versions = versionsMap[project.id] || [];

            return (
              <li
                key={project.id}
                className={`rounded-md border p-3 space-y-2 transition-colors ${
                  isActive
                    ? 'border-[#1B4D3E] dark:border-[#56A88B] bg-[#1B4D3E]/[0.05] dark:bg-[#56A88B]/[0.08]'
                    : 'border-[#EAE5DC] dark:border-[#262420] bg-[#FAF8F4] dark:bg-[#141311]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectProject(project)}
                    className="text-right min-w-0 flex-1 cursor-pointer"
                  >
                    <p className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9] truncate">
                      {project.title}
                    </p>
                    <p className="text-[11px] text-[#6E675C] dark:text-[#968F83] tabular-nums mt-0.5">
                      {project.chaptersCount} فصل · {project.pageFormat} · v{project.latestVersion} · جاهزية{' '}
                      {project.lastReadinessPercent}%
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDelete(project)}
                    aria-label={`حذف مشروع ${project.title}`}
                    className="text-[#8A8275] hover:text-[#9F2B1D] cursor-pointer p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-[#E5E0D8]/70 dark:border-[#262420]">
                  <button
                    type="button"
                    onClick={() => void handleToggleVersions(project)}
                    className="text-[11px] font-medium text-[#1B4D3E] dark:text-[#56A88B] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Clock className="w-3 h-3" strokeWidth={1.5} />
                    <span>سجل الإصدارات</span>
                    {isExpanded ? (
                      <ChevronUp className="w-3 h-3" strokeWidth={1.5} />
                    ) : (
                      <ChevronDown className="w-3 h-3" strokeWidth={1.5} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectProject(project)}
                    className="text-[11px] font-semibold text-[#171614] dark:text-[#F2EFE9] hover:underline cursor-pointer"
                  >
                    تحميل الإعدادات
                  </button>
                </div>

                {isExpanded && (
                  <div className="pt-1.5 space-y-1.5">
                    {versions.length === 0 ? (
                      <p className="text-[11px] text-[#7D7568]">لا توجد إصدارات مسجلة.</p>
                    ) : (
                      versions.map((ver) => (
                        <div
                          key={ver.id}
                          className="rounded-xs bg-white dark:bg-[#181715] border border-[#EAE5DC] dark:border-[#2A2825] px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#171614] dark:text-[#F2EFE9] tabular-nums">
                              v{ver.versionNumber} · {ACTION_LABELS[ver.actionKind]}
                            </span>
                            <span className="font-mono-code tabular-nums text-[#1B4D3E] dark:text-[#56A88B]">
                              {ver.readinessPercent}%
                            </span>
                          </div>
                          <p className="text-[#6E675C] dark:text-[#968F83] mt-0.5 truncate">{ver.note}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
};
