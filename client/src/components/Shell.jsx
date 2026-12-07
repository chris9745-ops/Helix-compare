import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAppStore } from '../lib/store';
import { getConnections } from '../lib/api';
import { useAuthUser } from './AuthGate';
import { GatewayPill } from './GatewayStatus';
import styles from './Shell.module.css';

const NAV = [
  { section: 'Schema' },
  { to: '/forms',  label: 'Forms & Fields', icon: '▦' },
  { to: '/menus',  label: 'Menus',          icon: '≡' },
  { section: 'Workflow', desktopOnly: true },
  { to: '/workflow', label: 'Workflow', icon: '⚙', desktopOnly: true },
  { to: '/layout', label: 'Form layout', icon: '▤', desktopOnly: true },
  { to: '/recent', label: 'Recent changes', icon: '◷', desktopOnly: true },
  { section: 'Compare' },
  { to: '/gap', label: 'Gap report', icon: '⊟' },
  { to: '/compare', label: 'Data compare', icon: '⇄' },
  { to: '/workflow-compare', label: 'Workflow compare', icon: '⇆', desktopOnly: true },
  { section: 'Config' },
  { to: '/connections', label: 'Connections', icon: '⬡' },
  { to: '/diagnostic',  label: 'Diagnostics', icon: '⚕' },
];

export default function Shell() {
  const { activeConnectionId, setActiveConnection } = useAppStore();
  const navigate = useNavigate();
  const authUser = useAuthUser();

  const { data: connections = [] } = useQuery({
    queryKey: ['connections'],
    queryFn: getConnections
  });

  const activeConn = connections.find(c => c.id === activeConnectionId);

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.brandIcon}>◈</span>
          <div>
            <div className={styles.brandName}>Helix Dev Tool</div>
            <div className={styles.brandSub}>AR System Studio</div>
          </div>
        </div>

        <div className={styles.connSelector}>
          <div className={styles.connLabel}>Instance</div>
          <select
            className={styles.connSelect}
            value={activeConnectionId || ''}
            onChange={e => {
              setActiveConnection(e.target.value || null);
              if (!e.target.value) navigate('/connections');
            }}
          >
            <option value="">— select —</option>
            {connections.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          {activeConn && (
            <div className={styles.connUrl}>{activeConn.baseUrl}</div>
          )}
        </div>

        <nav className={styles.nav}>
          {NAV.filter(item => !(item.desktopOnly && authUser?.hosted)).map((item, i) => {
            if (item.section) {
              return <div key={i} className={styles.navSection}>{item.section}</div>;
            }
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `${styles.navItem} ${isActive ? styles.active : ''}`
                }
              >
                <span className={styles.navIcon}>{item.icon}</span>
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          {!authUser?.hosted && <GatewayPill onClick={() => navigate('/workflow')} />}
          {authUser && (
            <div className={styles.userRow}>
              <span className={styles.userEmail} title={authUser.email}>{authUser.email}</span>
              <button className={styles.signOut} onClick={authUser.signOut}>Sign out</button>
            </div>
          )}
          <span className={styles.version}>v1.0.0 · Helix 25+</span>
        </div>
      </aside>

      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
