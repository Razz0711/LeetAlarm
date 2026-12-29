export function GuideView() {
  return (
    <div className="max-w-4xl space-y-8">
      <div className="pb-6 border-b border-white/[0.08]">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white">
          How LeetAlarm Works
        </h1>
        <p className="mt-2 text-base text-white/60 leading-relaxed">
          Both the live web alarm here and your native Android APK enforce the same contract: once the alarm fires, it polls your public LeetCode profile every 15 seconds until an <span className="font-medium text-white">Accepted</span> submission for the chosen problem lands with a timestamp newer than the alarm start time.
        </p>
      </div>

      {/* Comparison Table */}
      <section className="glass-panel rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs font-medium text-white/45">
                <th className="py-3.5 px-5">Capability</th>
                <th className="py-3.5 px-5">This Web App</th>
                <th className="py-3.5 px-5">Your Android APK</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              <tr>
                <td className="py-3.5 px-5 font-medium text-white">Real LeetCode verification</td>
                <td className="py-3.5 px-5 text-[#34D399] font-medium">Yes, via server proxy</td>
                <td className="py-3.5 px-5 text-[#34D399] font-medium">Yes, direct HTTPS</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-medium text-white">Wakes locked phone screen</td>
                <td className="py-3.5 px-5 text-white/55">No (tab must stay open)</td>
                <td className="py-3.5 px-5 text-white/90">Yes, full-screen alarm intent</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-medium text-white">Survives phone reboot</td>
                <td className="py-3.5 px-5 text-white/55">Settings persist locally</td>
                <td className="py-3.5 px-5 text-white/90">Yes, BOOT_COMPLETED receiver</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-medium text-white">Audio output</td>
                <td className="py-3.5 px-5 text-white/55">Web Audio synthesized tones</td>
                <td className="py-3.5 px-5 text-white/90">System STREAM_ALARM max volume</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-medium text-white">Network outage behavior</td>
                <td className="py-3.5 px-5 text-white/55">Keeps ringing (keeps retrying)</td>
                <td className="py-3.5 px-5 text-white/90">Keeps ringing (keeps retrying)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Setup Steps */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-white">
          Setting Up Your Patched Android App
        </h2>
        <div className="glass-panel rounded-2xl divide-y divide-white/[0.06]">
          {[
            {
              step: '01',
              title: 'Create or open the project in Android Studio',
              text: 'Place settings.gradle.kts, build.gradle.kts, app/build.gradle.kts, gradle-wrapper.properties, AndroidManifest.xml, Alarm.kt, and MainActivity.kt in their exact paths shown in the Android Fixes tab. Let Gradle sync using JDK 17.',
            },
            {
              step: '02',
              title: 'Grant the 3 required device permissions',
              text: 'After installing on your phone, approve Notifications, Full-Screen Intent (Android 14+), and Battery Optimization Exemption directly from the buttons added in the patched MainActivity.kt.',
            },
            {
              step: '03',
              title: 'Test with the 10-second trigger while locked',
              text: 'Enter your exact public LeetCode username and a problem slug (like two-sum), tap Test in 10 seconds, then lock your screen. Confirm the alarm fires, opens LeetCode, and stops automatically within 15 seconds of an Accepted submission.',
            },
            {
              step: '04',
              title: 'Keep one caveat in mind',
              text: 'LeetCode’s GraphQL endpoint is unofficial and only returns public submissions. Make sure your LeetCode submission history isn’t hidden and remember that already-solved problems still work because the alarm only accepts submissions made after it started ringing.',
            },
          ].map((item) => (
            <div key={item.step} className="p-5 sm:p-6 flex gap-5">
              <span className="font-mono text-sm font-semibold text-[#FF5232] tabular-nums shrink-0">
                {item.step}.
              </span>
              <div>
                <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                <p className="mt-1 text-sm text-white/60 leading-relaxed">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
