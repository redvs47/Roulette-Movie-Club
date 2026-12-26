import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from './Layout';

const STEPS = [
  { title: 'Everyone Suggests a Movie', text: 'When your club starts a movie night, each member adds one movie to the wheel.', icon: '🎬' },
  { title: 'The Wheel Picks', text: "Spin it and the wheel lands on tonight's movie. Your club never repeats a movie it already watched.", icon: '🎡' },
  { title: 'One Veto Each', text: "Not feeling the pick? Everyone gets one veto per movie night, and the wheel spins again without that movie.", icon: '✋' },
  { title: 'Watch, Then Review', text: 'Watch on your own or as a party. Then record a short video review and give it stars.', icon: '⭐' },
  { title: 'Then the Discussion Opens', text: "Once you've watched and sent your video review, you can see everyone else's and join the chat.", icon: '💬' },
];

// A quick tour after sign-up, and again anytime from Settings
export default function Tour() {
  const navigate = useNavigate();
  const location = useLocation();
  const next = (location.state && location.state.from) || '/dashboard';
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;
  const done = () => navigate(next, { replace: true });

  return (
    <div className="page narrow tour">
      <div className="card stack center">
        <div className="brand" style={{ justifyContent: 'center' }}><BrandMark /> Reel Society</div>
        <div className="tour-icon" aria-hidden="true">{step.icon}</div>
        <h1 style={{ margin: 0 }} aria-live="polite">{step.title}</h1>
        <p className="muted" style={{ margin: 0 }}>{step.text}</p>
        <div className="tour-dots" aria-label={`Step ${i + 1} of ${STEPS.length}`}>
          {STEPS.map((s, j) => <span key={s.title} className={j === i ? 'on' : ''} />)}
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          {i > 0 ? <button type="button" className="btn" onClick={() => setI(i - 1)}>Back</button> : <button type="button" className="link-btn subtle" onClick={done}>Skip the Tour</button>}
          <button type="button" className="btn btn-primary" onClick={() => (last ? done() : setI(i + 1))}>{last ? "Let's Go" : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}
