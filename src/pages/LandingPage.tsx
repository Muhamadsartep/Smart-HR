import React from 'react';
import { Building2, Users, Clock, Shield, Globe, ChevronRight, BarChart3, Calendar, Briefcase } from 'lucide-react';

const FEATURES = [
  {
    icon: Users,
    title: 'Employee Management',
    desc: 'Centralised employee records, onboarding workflows, and self-service portals for your entire workforce.',
    color: '#3B82F6',
  },
  {
    icon: Clock,
    title: 'Attendance & Geofencing',
    desc: 'GPS-verified clock-in/out, Wi-Fi validation, QR scanning, and real-time attendance dashboards.',
    color: '#10B981',
  },
  {
    icon: BarChart3,
    title: 'Payroll Processing',
    desc: 'Automated salary calculations, tax deductions, allowances, and downloadable payslips each cycle.',
    color: '#8B5CF6',
  },
  {
    icon: Calendar,
    title: 'Shift & Leave Management',
    desc: 'Drag-and-drop shift scheduling, multi-level leave approvals, and department-wide roster views.',
    color: '#F59E0B',
  },
  {
    icon: Shield,
    title: 'Role-Based Access Control',
    desc: 'Granular permissions per role, department-level visibility, and audit-ready compliance tracking.',
    color: '#EF4444',
  },
  {
    icon: Globe,
    title: 'Multi-Tenant & Multi-Industry',
    desc: 'Each organisation gets its own branded subdomain with industry-specific role templates out of the box.',
    color: '#06B6D4',
  },
];

const INDUSTRIES = [
  { label: 'Healthcare', icon: '🏥' },
  { label: 'Education', icon: '🎓' },
  { label: 'Technology', icon: '💻' },
  { label: 'Retail', icon: '🛒' },
  { label: 'Manufacturing', icon: '🏭' },
  { label: 'Hospitality', icon: '🏨' },
];

export default function LandingPage() {
  return (
    <div dir="ltr" style={{ minHeight: '100vh', background: '#fafbfc', fontFamily: "'Inter', system-ui, sans-serif", direction: 'ltr', textAlign: 'left' }}>
      <nav style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '16px 40px', background: '#fff', borderBottom: '1px solid #e5e7eb',
        position: 'sticky', top: 0, zIndex: 50,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10, background: '#111827',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Building2 size={20} color="#fff" />
          </div>
          <span style={{ fontWeight: 800, fontSize: 18, color: '#111827', letterSpacing: -0.5 }}>
            Kalar HR
          </span>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <a href="/login" style={{
            padding: '10px 24px', borderRadius: 10, fontWeight: 600, fontSize: 14,
            color: '#374151', background: '#f3f4f6', textDecoration: 'none',
            border: '1px solid #e5e7eb', transition: 'all 0.15s',
          }}>
            Sign In
          </a>
        </div>
      </nav>

      <section style={{
        textAlign: 'center', padding: '80px 20px 60px',
        background: 'linear-gradient(180deg, #fff 0%, #f0f4ff 100%)',
      }}>
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 8,
          padding: '6px 16px', borderRadius: 20, background: '#EEF2FF',
          color: '#4338CA', fontSize: 13, fontWeight: 600, marginBottom: 24,
        }}>
          <Briefcase size={14} />
          Multi-Tenant HR & Payroll Platform
        </div>
        <h1 style={{
          fontSize: 'clamp(32px, 5vw, 56px)', fontWeight: 900,
          lineHeight: 1.1, color: '#111827', maxWidth: 720, margin: '0 auto 20px',
          letterSpacing: -1.5,
        }}>
          All-in-One HR &<br />Attendance Solution<br />for Businesses
        </h1>
        <p style={{
          fontSize: 18, color: '#6B7280', maxWidth: 560, margin: '0 auto 36px',
          lineHeight: 1.6,
        }}>
          Manage employees, track attendance with GPS geofencing, process payroll,
          and handle leave — all from one platform. Built for organisations of every size and industry.
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <a href="/login" style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            padding: '14px 32px', borderRadius: 12, background: '#111827',
            color: '#fff', fontWeight: 700, fontSize: 15, textDecoration: 'none',
            boxShadow: '0 4px 14px rgba(0,0,0,0.15)',
            transition: 'transform 0.15s',
          }}>
            Get Started <ChevronRight size={16} />
          </a>
        </div>
      </section>

      <section style={{
        padding: '60px 20px',
        textAlign: 'center',
      }}>
        <p style={{ fontSize: 13, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 2, marginBottom: 16 }}>
          Trusted Across Industries
        </p>
        <div style={{
          display: 'flex', gap: 24, justifyContent: 'center', flexWrap: 'wrap', maxWidth: 700, margin: '0 auto',
        }}>
          {INDUSTRIES.map(ind => (
            <div key={ind.label} style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '10px 20px', borderRadius: 12,
              background: '#fff', border: '1px solid #e5e7eb',
              fontSize: 14, fontWeight: 600, color: '#374151',
            }}>
              <span style={{ fontSize: 20 }}>{ind.icon}</span> {ind.label}
            </div>
          ))}
        </div>
      </section>

      <section style={{ padding: '60px 20px 80px', maxWidth: 1100, margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: 48 }}>
          <h2 style={{ fontSize: 32, fontWeight: 800, color: '#111827', marginBottom: 12, letterSpacing: -0.5 }}>
            Everything You Need
          </h2>
          <p style={{ fontSize: 16, color: '#6B7280', maxWidth: 500, margin: '0 auto' }}>
            A complete human resources platform — from onboarding to payroll — purpose-built for multi-tenant organisations.
          </p>
        </div>
        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 24,
        }}>
          {FEATURES.map(f => (
            <div key={f.title} style={{
              background: '#fff', borderRadius: 16, padding: 28,
              border: '1px solid #e5e7eb',
              transition: 'box-shadow 0.2s',
            }}>
              <div style={{
                width: 44, height: 44, borderRadius: 12,
                background: `${f.color}14`, display: 'flex',
                alignItems: 'center', justifyContent: 'center', marginBottom: 16,
              }}>
                <f.icon size={22} color={f.color} />
              </div>
              <h3 style={{ fontSize: 17, fontWeight: 700, color: '#111827', marginBottom: 8 }}>{f.title}</h3>
              <p style={{ fontSize: 14, color: '#6B7280', lineHeight: 1.6, margin: 0 }}>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section style={{
        padding: '60px 20px', textAlign: 'center',
        background: '#111827', color: '#fff',
      }}>
        <h2 style={{ fontSize: 28, fontWeight: 800, marginBottom: 12, letterSpacing: -0.5 }}>
          Ready to Streamline Your HR?
        </h2>
        <p style={{ fontSize: 16, color: '#9CA3AF', maxWidth: 480, margin: '0 auto 28px' }}>
          Set up your organisation in minutes. Each tenant gets a dedicated subdomain, custom branding, and industry-specific roles.
        </p>
        <a href="/login" style={{
          display: 'inline-flex', alignItems: 'center', gap: 8,
          padding: '14px 32px', borderRadius: 12,
          background: '#3B82F6', color: '#fff', fontWeight: 700, fontSize: 15,
          textDecoration: 'none',
        }}>
          Start Now <ChevronRight size={16} />
        </a>
      </section>

      <footer style={{
        padding: '24px 40px', background: '#f9fafb', borderTop: '1px solid #e5e7eb',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12,
      }}>
        <span style={{ fontSize: 13, color: '#9CA3AF' }}>
          Multi-Tenant HR & Payroll SaaS
        </span>
        <span style={{ fontSize: 12, color: '#D1D5DB' }}>
          دروست کراوە لەلایەن Muhammad IT
        </span>
      </footer>
    </div>
  );
}
