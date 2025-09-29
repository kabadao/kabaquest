import PasskeyAuth from '@/components/PasskeyAuth';
import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { getStoredUserId } from '@/lib/adminAuth';

export default function AdminLoginPage() {
  const [, navigate] = useLocation();

  useEffect(() => {
    // If already authenticated (has userId), go to scan
    const uid = getStoredUserId();
    if (uid) navigate('/admin/scan');
  }, [navigate]);

  return (
    <div className="py-10">
      <PasskeyAuth
        onAuthComplete={() => {
          navigate('/admin/scan');
        }}
      />
    </div>
  );
}

