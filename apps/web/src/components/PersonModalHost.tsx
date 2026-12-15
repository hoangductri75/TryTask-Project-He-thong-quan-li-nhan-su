import { useEffect, useState } from 'react';
import PersonModal from './PersonModal';

// Một hộp hồ sơ dùng chung cho cả ứng dụng: mở khi có sự kiện trytask:open-person
export default function PersonModalHost() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const onOpen = (e: Event) => {
      const v = (e as CustomEvent<{ id?: string }>).detail?.id;
      if (v) setId(v);
    };
    window.addEventListener('trytask:open-person', onOpen);
    return () => window.removeEventListener('trytask:open-person', onOpen);
  }, []);
  return id ? <PersonModal personId={id} onClose={() => setId(null)} /> : null;
}
