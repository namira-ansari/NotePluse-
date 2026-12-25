interface HeadsetBotAvatarProps {
  persona: 'pulse' | 'voxq';
  active: boolean;
  size?: 'sm' | 'md' | 'lg';
  showEqualizer?: boolean;
}

export function HeadsetBotAvatar({
  persona,
  active,
  size = 'md',
  showEqualizer = true,
}: HeadsetBotAvatarProps) {
  const isPulse = persona === 'pulse';
  const dimClass =
    size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-14 h-14' : 'w-11 h-11';
  const svgDim = size === 'sm' ? 26 : size === 'lg' ? 40 : 32;
  const ringGrad = isPulse
    ? 'from-[#10B981] via-[#06B6D4] to-[#10B981]'
    : 'from-[#7C3AED] via-[#06B6D4] to-[#10B981]';
  const barColor = isPulse ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-cyan-500 dark:bg-cyan-400';

  return (
    <div className="inline-flex items-center gap-2 shrink-0 select-none">
      <div className={`relative ${dimClass} flex items-center justify-center`}>
        {/* Glow Ring */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-full bg-gradient-to-tr ${ringGrad} blur-[6px] transition-opacity duration-300 ${
            active ? 'opacity-80 bot-speaking-ring' : 'opacity-20'
          }`}
        />
        {/* Rotating Crisp Halo while speaking/streaming */}
        <div
          aria-hidden="true"
          className={`absolute -inset-[2px] rounded-full bg-gradient-to-tr ${ringGrad} transition-opacity duration-300 ${
            active ? 'opacity-95 bot-speaking-halo' : 'opacity-45'
          }`}
        />
        {/* Inner Chassis */}
        <div
          className={`relative z-10 w-[calc(100%-4px)] h-[calc(100%-4px)] rounded-full flex items-center justify-center bg-slate-100 dark:bg-[#0F172A] ${
            active ? 'bot-speaking-bob' : ''
          }`}
        >
          <svg
            width={svgDim}
            height={svgDim}
            viewBox="0 0 40 40"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label={`${isPulse ? 'Pulse' : 'VoxQ'} headset-bot avatar`}
          >
            {/* Headset Arch */}
            <path
              d="M9.5 21C9.5 14.3726 14.201 9 20 9C25.799 9 30.5 14.3726 30.5 21"
              stroke={isPulse ? '#10B981' : '#7C3AED'}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            {/* Ear Cups */}
            <rect
              x="6.5"
              y="18.5"
              width="4.8"
              height="9"
              rx="2.4"
              fill={isPulse ? '#10B981' : '#7C3AED'}
            />
            <rect
              x="28.7"
              y="18.5"
              width="4.8"
              height="9"
              rx="2.4"
              fill="#06B6D4"
            />
            {/* Bot Head / Visor */}
            <rect
              x="11"
              y="14"
              width="18"
              height="15"
              rx="6.2"
              className="fill-slate-800 dark:fill-[#1E293B]"
              stroke={isPulse ? '#34D399' : '#22D3EE'}
              strokeWidth="1.2"
            />
            {/* Eyes */}
            <circle
              cx="16.5"
              cy="20.5"
              r="2.1"
              fill={active ? (isPulse ? '#34D399' : '#22D3EE') : '#94A3B8'}
            />
            <circle
              cx="23.5"
              cy="20.5"
              r="2.1"
              fill={active ? (isPulse ? '#34D399' : '#22D3EE') : '#94A3B8'}
            />
            {/* Mouth / Acoustic bar */}
            <rect
              x="16.2"
              y="24.6"
              width="7.6"
              height={active ? '2.2' : '1.4'}
              rx="1.1"
              fill={active ? (isPulse ? '#10B981' : '#06B6D4') : '#64748B'}
            />
            {/* Boom Microphone */}
            <path
              d="M31 25.5C31 29.8 27.2 31.8 22.8 31.8"
              stroke="#06B6D4"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            <circle
              cx="22"
              cy="31.8"
              r="2"
              fill={active ? '#10B981' : '#06B6D4'}
            />
          </svg>
        </div>
      </div>

      {/* 3-Bar Equalizer beside mic */}
      {showEqualizer && (
        <div
          className={`flex items-end gap-[3px] h-5 px-1 ${active ? 'eq-active' : 'opacity-45'}`}
          aria-hidden="true"
          title={active ? 'Speaking / streaming' : 'Idle'}
        >
          <span className={`eq-bar w-[3px] h-3.5 rounded-full ${barColor}`} />
          <span className={`eq-bar w-[3px] h-5 rounded-full ${barColor}`} />
          <span className={`eq-bar w-[3px] h-3 rounded-full ${barColor}`} />
        </div>
      )}
    </div>
  );
}
