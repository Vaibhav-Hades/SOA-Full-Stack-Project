import { useState } from 'react';
import { CheckSquare, PlayCircle, Square } from 'lucide-react';

const STEPS: { title: string; detail: string; href?: string }[] = [
  { title: 'All green', detail: 'Show 7/7 services RUNNING and every instance registered in Eureka (open the Eureka link).', href: '#services' },
  { title: 'Register & sign in', detail: 'On the customer site create an account, then sign in. Show the new row in auth_db → users.', href: '#databases' },
  { title: 'Browse & order', detail: 'Open a restaurant, add dishes, place the order. Show the confirmation and the new row in order_db → orders.' },
  { title: 'Record payment', detail: 'Click Pay on the order page. Show the new row in payment_db → payments, then press Refresh to prove persistence.', href: '#databases' },
  { title: 'Load balancing', detail: 'Click "Send 10 Requests" and show responses alternating between 8092 and 8093.', href: '#loadbalancing' },
  { title: 'Kill Restaurant Service', detail: 'Stop it here. Card turns STOPPED, Eureka loses RESTAURANT-SERVICE, the restaurant probe fails, and the customer site shows "Restaurant Service unavailable" while orders still work.', href: '#services' },
  { title: 'Recover Restaurant Service', detail: 'Start it. Wait for RUNNING + Eureka UP (≈30–45 s for the gateway to pick it up), then reload restaurants.' },
  { title: 'Lose one Order instance', detail: 'Stop 8092. Send 10 requests: 8093 keeps answering; a few may fail until the gateway refreshes its cache — explain why.', href: '#loadbalancing' },
  { title: 'Lose both Order instances', detail: 'Stop 8093 too. Order operations fail with "Order Service unavailable". Start both again.' },
  { title: 'Payment / Auth / Gateway / Eureka', detail: 'Repeat for Payment (payments fail), Auth (login fails, existing JWTs keep working), Gateway (everything fails) and Eureka (existing routes keep working from cache; restarted services cannot register).' },
  { title: 'Security check', detail: 'Point to the "no token" probe returning 401 from the gateway.' },
];

export function DemoScript() {
  const [done, setDone] = useState<Set<number>>(new Set());
  const toggle = (i: number) => setDone((d) => { const n = new Set(d); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  return (
    <section id="script" className="ops-section">
      <div className="ops-section__head">
        <div><h2><PlayCircle size={18} /> Live demonstration script</h2><p>Tick steps as you present. {done.size}/{STEPS.length} done.</p></div>
        <button className="ops-btn" onClick={() => setDone(new Set())}>Reset</button>
      </div>
      <ol className="script">
        {STEPS.map((s, i) => (
          <li key={i} className={done.has(i) ? 'done' : ''}>
            <button onClick={() => toggle(i)} aria-label={`Mark step ${i + 1}`}>{done.has(i) ? <CheckSquare size={18} /> : <Square size={18} />}</button>
            <div><strong>{i + 1}. {s.title}</strong><span>{s.detail}</span></div>
            {s.href && <a href={s.href} className="ops-btn">Go</a>}
          </li>
        ))}
      </ol>
    </section>
  );
}
