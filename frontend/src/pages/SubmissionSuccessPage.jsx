// import { Link } from 'react-router-dom';
// import { CheckCircle2 } from 'lucide-react';

// export default function SubmissionSuccessPage() {
//   return (
//     <div className="mx-auto max-w-lg pt-12 text-center">
//       <div className="card px-8 py-12"><div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 size={34} /></div><h1 className="mt-6 text-2xl font-bold">Thank you!</h1><p className="mt-2 text-sm leading-6 text-slate-500">Your response has been submitted successfully.</p><Link to="/surveys" className="btn-primary mt-6">View other surveys</Link></div>
//     </div>
//   );
// }


import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ArrowRight, Sparkles } from 'lucide-react';
import api from '../services/api';
import Loading from '../components/Loading';

export default function SubmissionSuccessPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setStatus('loading');
    setError('');
    api.get(`/responses/check/${id}`)
      .then(({ data }) => {
        if (!active) return;
        if (data.submitted) {
          setStatus('confirmed');
        } else {
          navigate('/surveys', { replace: true });
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || 'We could not confirm your submission.');
        setStatus('error');
      });
    return () => { active = false; };
  }, [attempt, id, navigate]);

  if (status === 'loading') return <Loading />;
  if (status === 'error') {
    return (
      <div className="card mx-auto max-w-lg rounded-2xl border border-red-200/80 bg-white p-8 text-center shadow-sm">
        <AlertCircle size={24} className="mx-auto text-red-600" />
        <h1 className="mt-4 text-lg font-semibold text-slate-900">Submission not confirmed</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">{error}</p>
        <button
          type="button"
          onClick={() => setAttempt((value) => value + 1)}
          className="btn-primary mt-5"
        >
          Retry confirmation
        </button>
        <Link to="/surveys" className="btn-secondary mt-3 inline-flex w-full justify-center">
          Return to available surveys
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-12 text-center sm:py-16">
      <div className="card relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white px-8 py-12 shadow-xl shadow-slate-200/60">
        {/* Subtle top accent bar */}
        <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-emerald-400 via-emerald-500 to-brand-600" />

        {/* Success Icon */}
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/70 transition-transform duration-300 hover:scale-105">
          <CheckCircle2 size={36} />
        </div>

        {/* Status Pill */}
        <div className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          <Sparkles size={13} />
          <span>Response recorded</span>
        </div>

        {/* Copy */}
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          Thank you!
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-500">
          Your response has been submitted successfully. We appreciate you taking
          the time to share your feedback.
        </p>

        {/* Primary Action */}
        <Link
          to="/surveys"
          className="btn-primary group mt-8 inline-flex w-full items-center justify-center gap-2 shadow-sm shadow-brand-600/20 transition-all duration-200 hover:shadow-md active:scale-[0.98]"
        >
          <span>View other surveys</span>
          <ArrowRight
            size={17}
            className="transition-transform duration-200 group-hover:translate-x-1"
          />
        </Link>
      </div>
    </div>
  );
}