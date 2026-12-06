# User Guide — OpsPilot AI

## 1. Employee Workflow
1. **Log In**: Sign in at `/login` using your assigned employee email (e.g., `employee.a@alloinnoware.com`).
2. **Review Assigned Tasks**: On the **Employee Dashboard**, view KPIs (Assigned, Pending, Overdue, Completed), Today's Tasks, Upcoming Tasks, and your Completion History.
3. **Submit Portal Task (Ticket ID)**:
   - Click **Submit Completion** on a portal task (`Portal Task A`, `B`, or `C`).
   - Enter the portal Ticket ID (e.g., `TKT-2026-1042`), optionally attach a screenshot or comment, click **AI Pre-Check Proof**, and click **Submit Completion**.
4. **Submit Daily Operations Update (WhatsApp Proof)**:
   - First post your operational update in the designated WhatsApp Operations group.
   - Open `Daily Operations Update` in OpsPilot AI, upload your WhatsApp screenshot (e.g., `sample-data/sample_whatsapp_proof.png`), enter a brief summary, and submit.
5. **Single Submission Guarantee**: Once submitted, the cycle is marked `Completed` and cannot be double-submitted. The next recurring cycle appears automatically.

---

## 2. Manager Workflow
1. **Monitor Team Health**: Open **Manager Dashboard** to view employee-wise Pending, Completed, Overdue, Completion %, Acknowledgement Status, and Escalations.
2. **Acknowledge SLA Alerts**: Click **Acknowledge** on any alert (or open `/manager/acknowledge`), enter root-cause comments and a corrective action plan, and mark `Under Review`.
3. **AI Operations Assistant**: Open **AI Ops Assistant** (`/assistant`) and ask questions like *"Which employee has the most pending tasks?"* or *"Which tasks are overdue today?"*.
4. **Daily Manager Report**: Click **Generate AI Daily Manager Report** on the Manager Dashboard for verified daily metrics and AI observations.

---

## 3. Leadership / Founder's Office Workflow
1. **Leadership Escalation Dashboard** (`/leadership`): Inspect critical unresolved escalations, manager acknowledgement SLA breaches, delay durations, and click **Inspect** for full alert history.
2. **Analytics & ML Overdue Risk** (`/analytics`): Filter by employee or date range, inspect 6 Recharts visualizations, compare Logistic Regression vs Random Forest prototype metrics, and run what-if delay risk predictions.
3. **Settings & Task Master** (`/settings`): Add/edit recurring tasks, configure Demo Mode vs Production SLA timers, and inspect live data across all 7 database sheets.
