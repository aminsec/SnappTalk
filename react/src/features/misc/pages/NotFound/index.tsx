import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import styles from './NotFound.module.css';
import { Button } from '@/shared/components';

export default function NotFound(): React.ReactElement {
  const navigate = useNavigate();
  const location = useLocation();

  // React Router marks the first entry of a session with key "default".
  // If the user landed here directly there is no in-app history to go back to.
  const canGoBack = location.key !== 'default';

  return (
    <main className={styles.page}>
      <div className={styles.glowPrimary} aria-hidden="true" />
      <div className={styles.glowSecondary} aria-hidden="true" />

      <section className={styles.content}>
        <p className={styles.code} aria-hidden="true">404</p>

        <h1 className={styles.title}>Page not found</h1>
        <p className={styles.description}>
          The page you are looking for doesn&rsquo;t exist or has been moved.
        </p>

        <code className={styles.path} title={location.pathname}>
          {location.pathname}
        </code>

        <div className={styles.actions}>
          <Button size="md" onClick={() => navigate('/')}>
            Go to home
          </Button>
          {canGoBack && (
            <Button variant="outline" size="md" onClick={() => navigate(-1)}>
              Go back
            </Button>
          )}
        </div>
      </section>
    </main>
  );
}
