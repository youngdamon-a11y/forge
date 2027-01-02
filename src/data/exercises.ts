import type { Equipment, Exercise, Kind, Muscle, Pattern } from '../lib/types'

// id | name | equipment | muscle | secondary | pattern | animation | rank | kind | level | steps (;) | common mistake
const ROWS = `
squat-bb|Squat (Barbell)|barbell|quads|glutes,hamstrings,core|squat|squat-back|1|weight|2|Set the bar across your upper back, not your neck, and step back with feet about shoulder width.;Breathe in, brace your stomach, then sit down between your hips.;Go as deep as you can with heels flat and back firm.;Drive the floor away and stand up tall.|Letting the knees cave in. Push them out in line with your toes.
frontsquat-bb|Front Squat (Barbell)|barbell|quads|glutes,core,back|squat|squat-front|4|weight|3|Rest the bar on the front of your shoulders with elbows high.;Brace, then sit straight down with your chest up.;Drive up, leading with your elbows.|Dropping the elbows, which rolls the bar forward.
goblet|Goblet Squat (Dumbbell)|dumbbell|quads|glutes,core|squat|squat-goblet|3|weight|1|Hold one dumbbell upright against your chest.;Sit down between your knees with heels flat.;Pause for a moment at the bottom, then stand up.|Rushing the bottom. Own the position before you stand.
squat-bw|Squat (Bodyweight)|bodyweight|quads|glutes|squat|squat-body|6|body|1|Stand with feet shoulder width and arms out in front.;Sit down and back until your thighs are level with the floor.;Stand up and squeeze your glutes.|Coming up onto your toes. Keep your whole foot down.
squat-smith|Squat (Smith Machine)|machine|quads|glutes|squat|squat-back|5|weight|1|Set the bar on your upper back with feet slightly in front of it.;Unhook, then lower until your thighs are at least level.;Press through your whole foot to stand, then hook the bar back.|Feet too far back, which puts the strain on your knees.
legpress|Leg Press (Machine)|machine|quads|glutes,hamstrings|squat|legpress|2|weight|1|Sit back with your hips and lower back flat on the pad.;Place feet shoulder width in the middle of the plate.;Lower until your knees reach about 90 degrees.;Press back up without locking your knees hard.|Letting your lower back curl off the pad at the bottom.
hacksquat|Hack Squat (Machine)|machine|quads|glutes|squat|hacksquat|3|weight|2|Set your shoulders under the pads with your back flat.;Lower under control until your thighs pass level.;Drive up through mid-foot.|Bouncing out of the bottom.
pistol|Pistol Squat (Bodyweight)|bodyweight|quads|glutes,core|squat|squat-body|9|body|3|Stand on one leg with the other held out in front.;Lower slowly, reaching your arms forward to balance.;Drive up through your whole foot. Hold a door frame while you learn it.|Dropping the last few inches. Lower only as far as you can control.
deadlift-bb|Deadlift (Barbell)|barbell|hamstrings|glutes,back,forearms|hinge|deadlift|2|weight|2|Stand with the bar over the middle of your feet and grip it just outside your legs.;Bring your shins to the bar, lift your chest and flatten your back.;Push the floor away and keep the bar against your legs.;Stand tall, then lower it the same way.|Rounding your lower back. Lower the weight if you can't hold it flat.
sumo-bb|Sumo Deadlift (Barbell)|barbell|glutes|quads,hamstrings,back|hinge|deadlift|6|weight|3|Take a wide stance with toes out and hands inside your knees.;Drop your hips, lift your chest and push your knees out.;Push the floor apart and stand tall.|Hips shooting up first. Chest and hips should rise together.
trapbar|Trap Bar Deadlift (Barbell)|barbell|quads|glutes,hamstrings,back|hinge|deadlift|5|weight|1|Stand in the middle of the bar and grip the handles.;Lower your hips, chest up, arms long.;Push the floor away and stand tall.|Jerking the bar. Take up the slack before you push.
rdl-bb|Romanian Deadlift (Barbell)|barbell|hamstrings|glutes,back|hinge|rdl|1|weight|2|Stand tall with the bar against your thighs and knees slightly bent.;Push your hips back and slide the bar down your legs.;Stop when you feel a strong stretch, usually just below the knee.;Drive your hips forward to stand.|Turning it into a squat. Your knees should barely move.
rdl-db|Romanian Deadlift (Dumbbell)|dumbbell|hamstrings|glutes,back|hinge|rdl-db|3|weight|1|Hold dumbbells in front of your thighs with soft knees.;Push your hips back with a flat back.;Lower to mid-shin or until your hamstrings are tight.;Squeeze your glutes to stand.|Reaching for the floor by rounding your back.
goodmorning|Good Morning (Barbell)|barbell|hamstrings|glutes,back|hinge|goodmorning|8|weight|3|Set a light bar on your upper back.;With soft knees, push your hips back and lean forward.;Stop when your back is close to level, then drive your hips forward.|Going too heavy. Treat this as a light lift.
kbswing|Swing (Kettlebell)|kettlebell|glutes|hamstrings,core,back|hinge|swing|7|weight|2|Hinge and hike the bell back between your legs.;Snap your hips forward so it floats to chest height.;Let it fall, and hinge again as it passes your thighs.|Lifting with your arms. The power comes from your hips.
hipthrust|Hip Thrust (Barbell)|barbell|glutes|hamstrings|glutes|hipthrust|1|weight|2|Sit with your upper back against a bench and the padded bar over your hips.;Plant your feet so your shins are upright at the top.;Drive your hips up until your body is level, then squeeze.;Lower under control.|Arching your lower back at the top. Keep your ribs down.
hipthrust-m|Hip Thrust (Machine)|machine|glutes|hamstrings|glutes|hipthrust|2|weight|1|Set your back on the pad with the belt across your hips.;Drive up until your hips are level with your knees.;Pause, then lower slowly.|Short reps. Finish every one with your hips fully open.
glutebridge|Glute Bridge (Bodyweight)|bodyweight|glutes|hamstrings|glutes|bridge|4|body|1|Lie on your back with knees bent and feet flat.;Push through your heels to lift your hips.;Squeeze for a second at the top.|Pushing through your toes, which moves the work to your quads.
slbridge|Single Leg Glute Bridge (Bodyweight)|bodyweight|glutes|hamstrings,core|hinge|bridge|9|body|1|Lie on your back with one foot planted and the other leg straight.;Drive your hips up and keep them level.;Lower slowly and repeat, then swap legs.|Letting one hip drop.
kickback-c|Glute Kickback (Cable)|cable|glutes|hamstrings|glutes|kickback|3|weight|1|Strap the low cable to your ankle and hold the frame.;Push your leg back and slightly out.;Squeeze, then return slowly.|Swinging from the lower back.
abductor|Hip Abduction (Machine)|machine|glutes||glutes|abduct|5|weight|1|Sit back with your knees inside the pads.;Push your knees apart as far as you can.;Return slowly.|Letting the weights slam between reps.
pullthrough|Pull Through (Cable)|cable|glutes|hamstrings|glutes|pullthrough|6|weight|1|Face away from a low cable and hold the rope between your legs.;Hinge back, then drive your hips forward to stand tall.|Pulling with your arms.
lunge-db|Walking Lunge (Dumbbell)|dumbbell|quads|glutes,hamstrings|lunge|lunge|2|weight|1|Hold dumbbells at your sides and step forward.;Lower until your back knee nearly touches the floor.;Push through the front heel into the next step.|Taking tiny steps, which pushes your knee far over your toes.
bulgarian|Bulgarian Split Squat (Dumbbell)|dumbbell|quads|glutes,hamstrings|lunge|bulgarian|1|weight|2|Rest your back foot on a bench and hold dumbbells at your sides.;Lower straight down until your front thigh is level.;Drive up through the front heel.|Pushing off the back foot. It's only there for balance.
splitsquat|Split Squat (Bodyweight)|bodyweight|quads|glutes|lunge|lunge|4|body|1|Take a long stance with one foot forward.;Lower straight down until your back knee is just off the floor.;Push up through the front foot.|Leaning forward and bouncing.
stepup-db|Step Up (Dumbbell)|dumbbell|quads|glutes|lunge|stepup|3|weight|1|Place your whole foot on a knee-high box.;Drive through that foot to stand on top.;Lower slowly on the same leg.|Springing off the floor with the bottom foot.
lunge-bb|Lunge (Barbell)|barbell|quads|glutes,hamstrings|lunge|lunge-bb|5|weight|3|Set the bar on your upper back and step back with one foot.;Lower until your back knee nearly touches.;Drive through the front foot to stand.|Losing balance on a narrow stance. Keep feet hip width.
legext|Leg Extension (Machine)|machine|quads||quads|legext|1|weight|1|Line your knees up with the machine's pivot.;Straighten your legs and pause at the top.;Lower for two to three seconds.|Swinging the weight up.
sissy|Sissy Squat (Bodyweight)|bodyweight|quads|core|quads|sissy|3|body|3|Hold something for balance and rise onto your toes.;Lean back as your knees travel forward.;Lower as far as you can control, then stand.|Bending at the hips. Keep a straight line from knees to shoulders.
wallsit|Wall Sit|bodyweight|quads|glutes|quads|wallsit|2|time|1|Slide down a wall until your thighs are level.;Keep your back flat on the wall and hold.|Resting your hands on your thighs.
legcurl-l|Lying Leg Curl (Machine)|machine|hamstrings|calves|hams|legcurl-lying|2|weight|1|Lie face down with the pad just above your heels.;Curl your heels toward your glutes.;Lower slowly.|Lifting your hips off the pad.
legcurl-s|Seated Leg Curl (Machine)|machine|hamstrings|calves|hams|legcurl-seated|1|weight|1|Lock the thigh pad down and line your knees up with the pivot.;Pull your heels under you.;Return for two to three seconds.|Leaving the thigh pad loose, so your legs lift.
nordic|Nordic Curl (Bodyweight)|bodyweight|hamstrings|glutes|hams|nordic|3|body|3|Kneel with your ankles held down.;Lower your body forward as slowly as you can.;Catch yourself with your hands and push back up.|Bending at the hips.
slider|Slider Leg Curl (Bodyweight)|bodyweight|hamstrings|glutes,core|hams|bridge|4|body|2|Lie on your back with your heels on sliders or a towel.;Lift your hips, then slide your heels out slowly.;Pull them back in with your hips still up.|Letting your hips drop as your legs straighten.
calf-s|Standing Calf Raise (Machine)|machine|calves||calves|calf|1|weight|1|Set the balls of your feet on the step.;Drop your heels for a full stretch.;Rise as high as you can and pause.|Bouncing through short reps.
calf-seat|Seated Calf Raise (Machine)|machine|calves||calves|calf-seated|2|weight|1|Set the pad on your lower thighs.;Lower your heels fully, then press up.;Pause at the top.|Skipping the stretch at the bottom.
calf-db|Standing Calf Raise (Dumbbell)|dumbbell|calves||calves|calf|3|weight|1|Hold a dumbbell and stand with the ball of one foot on a step.;Lower your heel, then rise up tall.;Hold something for balance.|Going too fast to feel the muscle.
calf-bw|Single Leg Calf Raise (Bodyweight)|bodyweight|calves||calves|calf|4|body|1|Stand on one foot on a step and hold a wall.;Lower your heel below the step, then rise fully.|Stopping short at the top.
bench-bb|Bench Press (Barbell)|barbell|chest|triceps,shoulders|hpush|bench|1|weight|2|Lie with your eyes under the bar, feet flat and shoulder blades pulled together.;Grip a little wider than your shoulders and unrack.;Lower to mid-chest with elbows about 45 degrees out.;Press up and slightly back.|Flaring the elbows straight out, which is hard on your shoulders.
bench-db|Bench Press (Dumbbell)|dumbbell|chest|triceps,shoulders|hpush|bench-db|2|weight|1|Lie back with dumbbells over your chest.;Lower until your hands are level with your chest.;Press up and slightly together.|Letting the dumbbells drift out wide.
bench-m|Chest Press (Machine)|machine|chest|triceps,shoulders|hpush|chestpress|3|weight|1|Set the seat so the handles line up with mid-chest.;Press out without shrugging.;Return until you feel a stretch.|A seat that's too low, which shifts the work to your shoulders.
bench-smith|Bench Press (Smith Machine)|machine|chest|triceps,shoulders|hpush|bench|6|weight|1|Set the bench so the bar meets mid-chest.;Unhook, lower with control, then press.|Setting the bar over your neck.
pushup|Push Up|bodyweight|chest|triceps,shoulders,core|hpush|pushup|4|body|1|Set your hands just wider than your shoulders.;Hold a straight line from head to heels.;Lower until your chest nearly touches, then push up.|Sagging hips. Squeeze your glutes and brace.
pushup-dec|Decline Push Up|bodyweight|chest|shoulders,triceps,core|incline|pushup-dec|5|body|2|Put your feet on a bench and your hands on the floor.;Lower your chest between your hands.;Push up without letting your hips drop.|Looking up, which strains your neck.
decline-bb|Decline Bench Press (Barbell)|barbell|chest|triceps,shoulders|hpush|bench|8|weight|2|Secure your legs and lie back.;Lower the bar to your lower chest.;Press up over your shoulders.|Lowering toward your neck.
dip-chest|Chest Dip|bodyweight|chest|triceps,shoulders|hpush|dip|5|body|2|Support yourself on the bars and lean forward.;Lower until your elbows reach about 90 degrees.;Press up without shrugging.|Dropping too deep too soon. Build range over time.
floorpress|Floor Press (Dumbbell)|dumbbell|chest|triceps|hpush|bench-db|7|weight|1|Lie on the floor with knees bent.;Lower until your upper arms touch the floor.;Pause, then press.|Bouncing your elbows off the floor.
incline-bb|Incline Bench Press (Barbell)|barbell|chest|shoulders,triceps|incline|incline|2|weight|2|Set the bench to about 30 degrees.;Lower the bar to your upper chest.;Press up over your shoulders.|Setting the bench too steep, which turns it into a shoulder press.
incline-db|Incline Bench Press (Dumbbell)|dumbbell|chest|shoulders,triceps|incline|incline-db|1|weight|1|Set the bench to about 30 degrees.;Lower the dumbbells to the sides of your upper chest.;Press up and slightly together.|Losing your shoulder position. Keep your blades pulled back.
incline-m|Incline Chest Press (Machine)|machine|chest|shoulders,triceps|incline|chestpress|3|weight|1|Set the seat so the handles meet your upper chest.;Press up and away, then return slowly.|Shrugging as you press.
fly-c|Cable Fly|cable|chest|shoulders|chestiso|fly|1|weight|1|Set both cables at shoulder height and step forward.;With soft elbows, bring your hands together in front of your chest.;Open slowly until you feel a stretch.|Bending the elbows into a press.
pecdeck|Pec Deck (Machine)|machine|chest|shoulders|chestiso|fly|2|weight|1|Sit with your back flat and elbows slightly bent.;Bring the handles together and squeeze.;Open slowly.|Letting your shoulders roll forward.
fly-db|Chest Fly (Dumbbell)|dumbbell|chest|shoulders|chestiso|fly|3|weight|2|Lie on a bench with dumbbells over your chest and soft elbows.;Open your arms wide until you feel a stretch.;Bring them back in an arc.|Going too heavy. Choose a weight you can control.
ohp-bb|Overhead Press (Barbell)|barbell|shoulders|triceps,core|vpush|ohp|2|weight|2|Hold the bar at your collarbone with hands just outside your shoulders.;Squeeze your glutes and brace.;Press up, moving your head back out of the way.;Finish with the bar over the middle of your feet.|Leaning back. If you arch, the weight is too heavy.
ohp-db|Shoulder Press (Dumbbell)|dumbbell|shoulders|triceps|vpush|ohp-db|1|weight|1|Sit or stand with dumbbells at ear height.;Press up until your arms are straight.;Lower to ear height with control.|Arching your lower back.
ohp-m|Shoulder Press (Machine)|machine|shoulders|triceps|vpush|ohp-m|3|weight|1|Set the seat so the handles start at shoulder height.;Press up, then lower under control.|Shrugging your shoulders to your ears.
ohp-iso|Iso-Lateral Shoulder Press (Hammer Strength)|machine|shoulders|triceps|vpush|ohp-m|6|weight|1|Load the same plates on both sides, then set the seat so the handles start at about shoulder height.;Sit back against the pad with your feet flat and brace.;Press up until your arms are nearly straight. Each side moves on its own, so keep them level.;Lower slowly to shoulder height. Log the plates from both sides added together.|Letting your stronger side take over. If one arm lags, use less weight or press one side at a time.
arnold|Arnold Press (Dumbbell)|dumbbell|shoulders|triceps|vpush|ohp-db|4|weight|2|Start with palms facing you at chin height.;Turn your palms out as you press up.;Reverse it on the way down.|Rushing the turn.
pike|Pike Push Up|bodyweight|shoulders|triceps,core|vpush|pike|5|body|2|Walk your feet in so your hips are high.;Lower the top of your head toward the floor.;Push back up.|Letting your hips drop into a normal push up.
lateral-db|Lateral Raise (Dumbbell)|dumbbell|shoulders||sidedelt|lateral|1|weight|1|Hold light dumbbells at your sides with soft elbows.;Lift out to shoulder height, leading with your elbows.;Lower for two to three seconds.|Swinging. Drop the weight and slow down.
lateral-c|Lateral Raise (Cable)|cable|shoulders||sidedelt|lateral|2|weight|1|Stand side-on to a low cable and hold it with the far hand.;Lift out to shoulder height.;Lower slowly.|Shrugging to finish the rep.
lateral-m|Lateral Raise (Machine)|machine|shoulders||sidedelt|lateral|3|weight|1|Set your elbows against the pads.;Raise to shoulder height, pause, then lower slowly.|Pushing with your hands. Drive through your elbows.
front-db|Front Raise (Dumbbell)|dumbbell|shoulders||sidedelt|frontraise|7|weight|1|Hold dumbbells in front of your thighs.;Raise to shoulder height with soft elbows.;Lower slowly.|Leaning back to swing the weight.
upright|Upright Row (Cable)|cable|shoulders|biceps,back|sidedelt|upright|6|weight|2|Hold a low bar with hands shoulder width.;Pull up to your lower chest, leading with your elbows.;Lower slowly.|A narrow grip pulled high, which can pinch your shoulders.
rear-c|Face Pull (Cable)|cable|shoulders|back|reardelt|facepull|1|weight|1|Set a rope at face height.;Pull toward your forehead and turn your hands up.;Squeeze between your shoulder blades.|Going so heavy that you lean back.
rear-db|Rear Delt Fly (Dumbbell)|dumbbell|shoulders|back|reardelt|reardelt|3|weight|1|Hinge forward with a flat back and light dumbbells hanging.;Lift out to the sides with soft elbows.;Lower slowly.|Turning it into a row.
rear-m|Reverse Fly (Machine)|machine|shoulders|back|reardelt|fly|2|weight|1|Sit facing the pad with handles at shoulder height.;Open your arms wide and squeeze.;Return slowly.|Shrugging your shoulders.
row-bb|Bent Over Row (Barbell)|barbell|back|biceps,forearms|hpull|row|2|weight|2|Hinge until your chest is close to level, with a flat back.;Pull the bar to your lower ribs.;Lower until your arms are straight.|Standing up as you pull. Hold your angle.
row-db|Dumbbell Row|dumbbell|back|biceps,forearms|hpull|row-db|3|weight|1|Put one hand and knee on a bench with a flat back.;Pull the dumbbell toward your hip.;Lower until your arm is long.|Twisting your body to lift more.
row-c|Seated Cable Row|cable|back|biceps,forearms|hpull|row-seated|1|weight|1|Sit tall with knees soft.;Pull the handle to your stomach and squeeze your shoulder blades.;Reach forward slowly without rounding.|Rocking back and forth.
row-cs|Chest Supported Row (Dumbbell)|dumbbell|back|biceps,shoulders|hpull|row-cs|4|weight|1|Lie face down on a bench set to about 30 degrees.;Pull the dumbbells toward your hips.;Lower fully.|Lifting your chest off the pad.
row-m|Seated Row (Machine)|machine|back|biceps|hpull|row-m|5|weight|1|Set the chest pad so you can just reach the handles.;Pull back and squeeze, then return slowly.|Shrugging as you pull.
row-t|T Bar Row|barbell|back|biceps,forearms|hpull|row|6|weight|2|Stand over the bar with a flat back.;Pull the handle to your chest.;Lower until your arms are straight.|Rounding your back as you tire.
row-iso|Iso-Lateral Row (Hammer Strength)|machine|back|biceps,shoulders|hpull|row-m|8|weight|1|Load the same plates on both sides, then set the seat so the pad sits against your chest and you can just reach the handles.;Sit tall with your chest on the pad and your feet flat.;Pull your elbows back past your sides and squeeze your shoulder blades. Each side moves on its own, so keep them level.;Let your arms go long slowly. Log the plates from both sides added together.|Leaning back to finish the pull. If your chest leaves the pad, use less weight.
row-inv|Inverted Row|bodyweight|back|biceps,core|hpull|invrow|7|body|1|Hang under a bar or sturdy table with your body straight.;Pull your chest to the bar.;Lower slowly.|Letting your hips sag.
pulldown|Lat Pulldown (Cable)|cable|back|biceps,forearms|vpull|pulldown|1|weight|1|Grip wider than your shoulders and lock your thighs under the pad.;Pull the bar to your upper chest, elbows down.;Let it rise until your arms are long.|Leaning far back and yanking it down.
pulldown-cg|Lat Pulldown Close Grip (Cable)|cable|back|biceps|vpull|pulldown|4|weight|1|Use the narrow handle and sit tall.;Pull to your upper chest.;Return slowly to a full stretch.|Cutting the top of the rep short.
pullup|Pull Up|bodyweight|back|biceps,forearms,core|vpull|pullup|2|body|2|Hang with hands just wider than your shoulders.;Pull your chest toward the bar.;Lower all the way down.|Half reps. Use a band until you can do the full range.
chinup|Chin Up|bodyweight|back|biceps,forearms|vpull|pullup|3|body|2|Hang with palms facing you, shoulder width.;Pull until your chin clears the bar.;Lower fully.|Swinging your legs.
pullup-a|Pull Up (Assisted)|machine|back|biceps|vpull|pullup|5|weight|1|Set the help weight. More weight makes it easier.;Pull your chest up, then lower slowly.|Using so much help that there's no work left.
pullover|Straight Arm Pulldown (Cable)|cable|back|triceps,core|vpull|straightarm|7|weight|1|Face a high cable with arms almost straight.;Sweep the bar down to your thighs.;Let it rise slowly.|Bending your elbows.
shrug-db|Shrug (Dumbbell)|dumbbell|back|forearms|traps|shrug|1|weight|1|Hold dumbbells at your sides.;Lift your shoulders straight up and pause.;Lower slowly.|Rolling your shoulders.
shrug-bb|Shrug (Barbell)|barbell|back|forearms|traps|shrug|2|weight|1|Hold the bar at arm's length.;Lift your shoulders toward your ears.;Pause, then lower.|Bending your arms.
backext|Back Extension|bodyweight|back|glutes,hamstrings|other|backext|1|body|1|Set the pad just below your hips.;Lower with a flat back.;Rise until your body is straight.|Arching past straight at the top.
curl-db|Bicep Curl (Dumbbell)|dumbbell|biceps|forearms|biceps|curl|1|weight|1|Stand tall with palms forward.;Curl without moving your elbows.;Lower for two to three seconds.|Swinging your body.
curl-bb|Bicep Curl (Barbell)|barbell|biceps|forearms|biceps|curl|3|weight|1|Hold the bar at shoulder width.;Keep your elbows by your sides and curl.;Lower fully.|Leaning back to finish.
curl-hammer|Hammer Curl (Dumbbell)|dumbbell|biceps|forearms|biceps|curl|2|weight|1|Hold dumbbells with palms facing in.;Curl up, then lower slowly.|Letting your elbows drift forward.
curl-inc|Incline Curl (Dumbbell)|dumbbell|biceps|forearms|biceps|curl-inc|5|weight|1|Lie back on a bench set to about 60 degrees with arms hanging.;Curl without moving your upper arms.;Lower to a full stretch.|Bringing your elbows forward.
curl-preacher|Preacher Curl (Machine)|machine|biceps|forearms|biceps|preacher|4|weight|1|Rest your upper arms flat on the pad.;Curl up and squeeze.;Lower until your arms are nearly straight.|Dropping the weight at the bottom.
curl-c|Bicep Curl (Cable)|cable|biceps|forearms|biceps|curl-cable|6|weight|1|Stand facing a low cable.;Curl with your elbows at your sides.;Lower slowly.|Stepping back and leaning.
curl-towel|Towel Curl|bodyweight|biceps|forearms|other|curl-towel|9|body|1|Stand with your back against a wall and loop a towel under one foot.;Hold both ends with palms up and curl, pushing back with your leg to make it hard.;Keep some push on as you lower. Do every rep, then swap legs.|Letting the towel go slack. Your leg is the weight, so keep pushing.
pushdown|Triceps Pushdown (Cable)|cable|triceps||triceps|pushdown|1|weight|1|Hold the rope with elbows at your sides.;Push down until your arms are straight.;Return to about 90 degrees.|Letting your elbows move forward.
ohext-c|Overhead Triceps Extension (Cable)|cable|triceps||triceps|ohext|2|weight|1|Face away from the cable with your hands behind your head.;Straighten your arms overhead.;Bend slowly for a deep stretch.|Flaring your elbows wide.
ohext-db|Overhead Triceps Extension (Dumbbell)|dumbbell|triceps||triceps|ohext|3|weight|1|Hold one dumbbell overhead with both hands.;Lower it behind your head.;Straighten your arms.|Arching your back.
skull|Skullcrusher (Barbell)|barbell|triceps||triceps|skull|4|weight|2|Lie on a bench with the bar over your shoulders.;Bend your elbows to lower it just behind your head.;Straighten your arms.|Moving your upper arms.
cgbench|Close Grip Bench Press (Barbell)|barbell|triceps|chest,shoulders|triceps|bench|6|weight|2|Grip the bar at shoulder width.;Lower to your lower chest with elbows close.;Press up.|Gripping too narrow, which hurts your wrists.
dip-tri|Triceps Dip|bodyweight|triceps|chest,shoulders|triceps|dip|7|body|2|Hold yourself upright on the bars.;Lower with elbows pointing back.;Press up fully.|Leaning forward, which shifts work to your chest.
benchdip|Bench Dip|bodyweight|triceps|chest,shoulders|triceps|benchdip|8|body|1|Set your hands on a bench behind you with legs out.;Lower until your elbows reach about 90 degrees.;Press up.|Going too deep and straining your shoulders.
pushup-close|Close Grip Push Up|bodyweight|triceps|chest,core|triceps|pushup|5|body|1|Set your hands under your chest.;Lower with your elbows close to your body.;Push up.|Flaring your elbows.
wrist|Wrist Curl (Dumbbell)|dumbbell|forearms||forearms|wrist|2|weight|1|Rest your forearms on your thighs with palms up.;Let the weight roll to your fingers, then curl it up.|Moving your whole arm.
farmer|Farmer's Walk (Dumbbell)|dumbbell|forearms|core,back|forearms|carry|1|time|1|Pick up heavy dumbbells and stand tall.;Walk with short, steady steps.;Stop before your grip fails.|Leaning to one side.
plank|Plank|bodyweight|core|shoulders|core|plank|1|time|1|Rest on your forearms with elbows under your shoulders.;Hold a straight line from head to heels.;Keep breathing.|Letting your hips sag or rise.
sideplank|Side Plank|bodyweight|core|glutes|core|plank|5|time|1|Lie on your side with your elbow under your shoulder.;Lift your hips into a straight line and hold.;Swap sides.|Rolling your top shoulder forward.
crunch-c|Cable Crunch|cable|core||core|crunch-cable|2|weight|1|Kneel facing a high cable with the rope by your head.;Curl your ribs toward your hips.;Return slowly.|Sitting back with your hips.
legraise|Hanging Leg Raise|bodyweight|core|forearms|core|legraise|4|body|2|Hang from a bar.;Lift your knees or straight legs, curling your hips up.;Lower without swinging.|Swinging between reps.
crunch|Crunch|bodyweight|core||core|crunch|6|body|1|Lie on your back with knees bent.;Curl your shoulders off the floor.;Lower slowly.|Pulling on your neck.
abwheel|Ab Wheel Rollout|other|core|back,shoulders|core|abwheel|7|body|3|Kneel with the wheel under your shoulders.;Roll forward as far as you can hold a flat back.;Pull back with your stomach.|Letting your lower back sag.
deadbug|Dead Bug|bodyweight|core||core|deadbug|3|body|1|Lie on your back with arms and knees up.;Lower the opposite arm and leg without arching.;Return and swap sides.|Your back lifting off the floor.
pallof|Pallof Press (Cable)|cable|core|shoulders|core|pallof|8|weight|1|Stand side-on to a cable at chest height.;Press the handle straight out and hold for two seconds.;Bring it back slowly.|Letting the cable twist you.
russian|Russian Twist|bodyweight|core||core|crunch|9|body|1|Sit with your knees bent and lean back slightly.;Turn your chest side to side under control.|Moving only your arms.
climber|Mountain Climber|bodyweight|core|shoulders,cardio|core|climber|10|time|1|Start in a push up position.;Drive one knee toward your chest, then switch quickly.|Bouncing your hips.
run|Running|other|cardio|quads,calves|cardio|run|2|cardio|1|Start easy for five minutes.;Hold a pace where you can still speak in short sentences.|Starting too fast.
treadmill|Treadmill|machine|cardio|quads,calves|cardio|run|1|cardio|1|Set a gentle incline and an easy pace.;For fat loss, a brisk uphill walk works well.|Holding the rails.
walk|Walking|other|cardio|calves|cardio|walk|3|cardio|1|Walk briskly with relaxed shoulders.|Treating it as too easy to count. It adds up.
bike|Cycling|machine|cardio|quads|cardio|bike|4|cardio|1|Set the saddle so your knee is slightly bent at the bottom.;Keep a smooth, steady rhythm.|A saddle that's too low, which strains your knees.
rower|Rowing Machine|machine|cardio|back,quads|cardio|rower|5|cardio|1|Push with your legs first, then lean back, then pull.;Reverse the order on the way in.|Pulling with your arms too early.
elliptical|Elliptical|machine|cardio|quads|cardio|walk|6|cardio|1|Stand tall and push and pull the handles.;Keep a steady rhythm.|Leaning on the handles.
stairs|Stair Climber|machine|cardio|glutes,quads|cardio|stepup|7|cardio|1|Step with your whole foot.;Stay tall and off the handrails.|Leaning on the rails.
swim|Swimming|other|cardio|back,shoulders|cardio|swim|8|cardio|1|Warm up with easy lengths.;Rest briefly between sets of lengths.|Holding your breath.
rope|Jump Rope|other|cardio|calves|cardio|jump|9|time|1|Turn the rope with your wrists.;Take small, quiet jumps.|Jumping too high.
`

export const EXERCISES: Exercise[] = ROWS.trim()
  .split('\n')
  .map((row) => {
    const [id, name, equipment, muscle, secondary, pattern, anim, rank, kind, level, steps, mistake] = row.split('|')
    return {
      id,
      name,
      equipment: equipment as Equipment,
      muscle: muscle as Muscle,
      secondary: (secondary ? secondary.split(',') : []) as Muscle[],
      pattern: pattern as Pattern,
      anim,
      rank: Number(rank),
      kind: kind as Kind,
      level: Number(level) as 1 | 2 | 3,
      steps: steps.split(';'),
      mistake,
    }
  })

export const MUSCLES: { id: Muscle; label: string }[] = [
  { id: 'chest', label: 'Chest' },
  { id: 'back', label: 'Back' },
  { id: 'shoulders', label: 'Shoulders' },
  { id: 'biceps', label: 'Biceps' },
  { id: 'triceps', label: 'Triceps' },
  { id: 'forearms', label: 'Forearms' },
  { id: 'quads', label: 'Quads' },
  { id: 'hamstrings', label: 'Hamstrings' },
  { id: 'glutes', label: 'Glutes' },
  { id: 'calves', label: 'Calves' },
  { id: 'core', label: 'Core' },
  { id: 'cardio', label: 'Cardio' },
]

export const muscleLabel = (m: Muscle): string => MUSCLES.find((x) => x.id === m)?.label ?? m

export const EQUIPMENT: { id: Equipment; label: string }[] = [
  { id: 'barbell', label: 'Barbell' },
  { id: 'dumbbell', label: 'Dumbbell' },
  { id: 'machine', label: 'Machine' },
  { id: 'cable', label: 'Cable' },
  { id: 'bodyweight', label: 'Bodyweight' },
  { id: 'kettlebell', label: 'Kettlebell' },
  { id: 'band', label: 'Band' },
  { id: 'other', label: 'Other' },
]
