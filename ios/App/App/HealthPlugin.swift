import Capacitor
import Foundation
import HealthKit

/// Reads activity, sleep, weight and workouts from Apple Health, and saves what you log back to it.
/// The TypeScript side is src/lib/native.ts. All times cross over as milliseconds since 1970.
@objc(HealthPlugin)
public class HealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthPlugin"
    public let jsName = "ForgeHealth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveWorkout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveWeight", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveFood", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveWater", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]

    private let store = HKHealthStore()

    /// Marks everything Forge writes, so an edit or delete in the app can find it again.
    private static let idKey = "ForgeID"

    private static let distances: [HKQuantityTypeIdentifier] = [
        .distanceWalkingRunning, .distanceCycling, .distanceSwimming
    ]
    private static let foodTypes: [HKQuantityTypeIdentifier] = [
        .dietaryEnergyConsumed, .dietaryProtein, .dietaryCarbohydrates, .dietaryFatTotal, .dietaryFiber
    ]

    private var writeTypes: Set<HKSampleType> {
        var types: Set<HKSampleType> = [
            HKObjectType.workoutType(), HKQuantityType(.activeEnergyBurned),
            HKQuantityType(.bodyMass), HKQuantityType(.dietaryWater)
        ]
        Self.foodTypes.forEach { types.insert(HKQuantityType($0)) }
        return types
    }

    private var readTypes: Set<HKObjectType> {
        var types: Set<HKObjectType> = [
            HKObjectType.workoutType(), HKQuantityType(.stepCount), HKQuantityType(.activeEnergyBurned),
            HKQuantityType(.restingHeartRate), HKQuantityType(.heartRateVariabilitySDNN),
            HKQuantityType(.bodyMass), HKCategoryType(.sleepAnalysis)
        ]
        Self.distances.forEach { types.insert(HKQuantityType($0)) }
        return types
    }

    // MARK: Access

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    /// Apple never tells an app whether reading was refused, so this only reports that you were asked.
    @objc func requestAccess(_ call: CAPPluginCall) {
        run(call) {
            try await self.store.requestAuthorization(toShare: self.writeTypes, read: self.readTypes)
            return [:]
        }
    }

    // MARK: Reading

    @objc func read(_ call: CAPPluginCall) {
        let days = max(1, call.getInt("days") ?? 14)
        run(call) {
            let calendar = Calendar.current
            let now = Date()
            let today = calendar.startOfDay(for: now)
            let start = calendar.date(byAdding: .day, value: 1 - days, to: today) ?? today

            var byDay: [String: [String: Any]] = [:]
            func put(_ date: Date, _ field: String, _ value: Double) {
                byDay[Self.key(date), default: [:]][field] = value
            }

            // Apple's own totals, which count overlapping phone and watch data once.
            let perMinute = HKUnit.count().unitDivided(by: .minute())
            for (day, value) in try await self.daily(.stepCount, .cumulativeSum, .count(), from: start, to: now) {
                put(day, "steps", value.rounded())
            }
            for (day, value) in try await self.daily(.activeEnergyBurned, .cumulativeSum, .kilocalorie(), from: start, to: now) {
                put(day, "activeKcal", value.rounded())
            }
            for (day, value) in try await self.daily(.restingHeartRate, .discreteAverage, perMinute, from: start, to: now) {
                put(day, "restingHr", value.rounded())
            }
            for (day, value) in try await self.daily(.heartRateVariabilitySDNN, .discreteAverage, .secondUnit(with: .milli), from: start, to: now) {
                put(day, "hrv", value.rounded())
            }
            for (day, hours) in try await self.sleep(from: start, to: now) {
                byDay[day, default: [:]]["sleepH"] = (hours * 10).rounded() / 10
            }

            let rows: [[String: Any]] = byDay
                .sorted { $0.key < $1.key }
                .map { day, values in values.merging(["date": day]) { own, _ in own } }
            return [
                "days": rows,
                "weights": try await self.weights(from: start, to: now),
                "workouts": try await self.workouts(from: start, to: now)
            ]
        }
    }

    private func daily(
        _ id: HKQuantityTypeIdentifier, _ options: HKStatisticsOptions, _ unit: HKUnit, from start: Date, to end: Date
    ) async throws -> [(Date, Double)] {
        let window = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
        let query = HKStatisticsCollectionQueryDescriptor(
            predicate: .quantitySample(type: HKQuantityType(id), predicate: window),
            options: options,
            anchorDate: start,
            intervalComponents: DateComponents(day: 1)
        )
        let result = try await query.result(for: store)
        var out: [(Date, Double)] = []
        result.enumerateStatistics(from: start, to: end) { stats, _ in
            let quantity = options.contains(.cumulativeSum) ? stats.sumQuantity() : stats.averageQuantity()
            if let quantity { out.append((stats.startDate, quantity.doubleValue(for: unit))) }
        }
        return out
    }

    /// Hours asleep for the day you woke up. A watch and a phone can both record a night, so overlaps count once.
    private func sleep(from start: Date, to end: Date) async throws -> [String: Double] {
        let calendar = Calendar.current
        let early = calendar.date(byAdding: .day, value: -1, to: start) ?? start
        let query = HKSampleQueryDescriptor(
            predicates: [.categorySample(
                type: HKCategoryType(.sleepAnalysis),
                predicate: HKQuery.predicateForSamples(withStart: early, end: end, options: [])
            )],
            sortDescriptors: [SortDescriptor(\.startDate)]
        )
        let asleep = Set(HKCategoryValueSleepAnalysis.allAsleepValues.map(\.rawValue))
        let spans = try await query.result(for: store).filter { asleep.contains($0.value) }

        var hours: [String: Double] = [:]
        var until = Date.distantPast
        for span in spans where span.endDate > until {
            let from = max(span.startDate, until)
            until = span.endDate
            // Sleep that ends in the evening is the start of the next night.
            let wake = calendar.date(byAdding: .hour, value: 5, to: span.endDate) ?? span.endDate
            if wake >= start {
                hours[Self.key(wake), default: 0] += span.endDate.timeIntervalSince(from) / 3600
            }
        }
        return hours
    }

    private func notMine(from start: Date, to end: Date) -> NSPredicate {
        NSCompoundPredicate(andPredicateWithSubpredicates: [
            HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate),
            NSCompoundPredicate(notPredicateWithSubpredicate: HKQuery.predicateForObjects(from: HKSource.default()))
        ])
    }

    private func weights(from start: Date, to end: Date) async throws -> [[String: Any]] {
        let query = HKSampleQueryDescriptor(
            predicates: [.quantitySample(type: HKQuantityType(.bodyMass), predicate: notMine(from: start, to: end))],
            sortDescriptors: [SortDescriptor(\.startDate)]
        )
        return try await query.result(for: store).map { sample in
            [
                "id": Self.importId(sample.startDate),
                "at": Self.millis(sample.startDate),
                "kg": sample.quantity.doubleValue(for: .gramUnit(with: .kilo))
            ]
        }
    }

    private func workouts(from start: Date, to end: Date) async throws -> [[String: Any]] {
        let query = HKSampleQueryDescriptor(
            predicates: [.workout(notMine(from: start, to: end))],
            sortDescriptors: [SortDescriptor(\.startDate)]
        )
        return try await query.result(for: store).map { workout in
            var row: [String: Any] = [
                "id": Self.importId(workout.startDate),
                "start": Self.millis(workout.startDate),
                "end": Self.millis(workout.endDate),
                "type": Self.name(workout.workoutActivityType)
            ]
            if let energy = workout.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity() {
                row["kcal"] = energy.doubleValue(for: .kilocalorie()).rounded()
            }
            for id in Self.distances {
                if let distance = workout.statistics(for: HKQuantityType(id))?.sumQuantity() {
                    row["metres"] = distance.doubleValue(for: .meter()).rounded()
                    break
                }
            }
            return row
        }
    }

    // MARK: Saving

    @objc func saveWorkout(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let start = date(call, "start"), let end = date(call, "end"), end > start else {
            return call.reject("This workout has no start or end time.")
        }
        let kcal = call.getDouble("kcal") ?? 0
        let name = call.getString("name") ?? "Workout"
        write(call) {
            guard self.allowed(HKObjectType.workoutType()) else { return }
            // Workouts can't be replaced in one step, so an edited one is removed and saved again.
            await self.delete(id, from: [HKObjectType.workoutType(), HKQuantityType(.activeEnergyBurned)])
            let setup = HKWorkoutConfiguration()
            setup.activityType = .traditionalStrengthTraining
            setup.locationType = .indoor
            let builder = HKWorkoutBuilder(healthStore: self.store, configuration: setup, device: .local())
            try await builder.beginCollection(at: start)
            try await builder.addMetadata([Self.idKey: id, HKMetadataKeyWorkoutBrandName: name])
            if kcal > 0, self.allowed(HKQuantityType(.activeEnergyBurned)) {
                try await builder.addSamples([HKQuantitySample(
                    type: HKQuantityType(.activeEnergyBurned),
                    quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal),
                    start: start, end: end, metadata: [Self.idKey: id]
                )])
            }
            try await builder.endCollection(at: end)
            _ = try await builder.finishWorkout()
        }
    }

    @objc func saveWeight(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let at = date(call, "at"), let kg = call.getDouble("kg"), kg > 0 else {
            return call.reject("This weigh-in has no weight.")
        }
        write(call) {
            await self.delete(id, from: [HKQuantityType(.bodyMass)])
            try await self.save([self.sample(.bodyMass, kg, .gramUnit(with: .kilo), at: at, id: id)])
        }
    }

    @objc func saveFood(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let at = date(call, "at") else {
            return call.reject("This food has no time.")
        }
        let amounts: [(HKQuantityTypeIdentifier, Double, HKUnit)] = [
            (.dietaryEnergyConsumed, call.getDouble("kcal") ?? 0, .kilocalorie()),
            (.dietaryProtein, call.getDouble("p") ?? 0, .gram()),
            (.dietaryCarbohydrates, call.getDouble("c") ?? 0, .gram()),
            (.dietaryFatTotal, call.getDouble("f") ?? 0, .gram()),
            (.dietaryFiber, call.getDouble("fibre") ?? 0, .gram())
        ]
        let name = call.getString("name") ?? "Food"
        write(call) {
            await self.delete(id, from: Self.foodTypes.map { HKQuantityType($0) })
            try await self.save(amounts.filter { $0.1 > 0 }.map { type, amount, unit in
                self.sample(type, amount, unit, at: at, id: id, extra: [HKMetadataKeyFoodType: name])
            })
        }
    }

    @objc func saveWater(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let at = date(call, "at"), let ml = call.getDouble("ml"), ml > 0 else {
            return call.reject("There's no water to save.")
        }
        write(call) {
            await self.delete(id, from: [HKQuantityType(.dietaryWater)])
            try await self.save([self.sample(.dietaryWater, ml, .literUnit(with: .milli), at: at, id: id)])
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("Nothing to remove.") }
        write(call) { await self.delete(id, from: Array(self.writeTypes)) }
    }

    private func sample(
        _ type: HKQuantityTypeIdentifier, _ amount: Double, _ unit: HKUnit, at: Date, id: String, extra: [String: Any] = [:]
    ) -> HKQuantitySample {
        HKQuantitySample(
            type: HKQuantityType(type), quantity: HKQuantity(unit: unit, doubleValue: amount),
            start: at, end: at, metadata: extra.merging([Self.idKey: id]) { _, own in own }
        )
    }

    /// You can switch single types off in Health, so save the ones that are allowed and leave the rest.
    private func save(_ samples: [HKQuantitySample]) async throws {
        let ok = samples.filter { allowed($0.quantityType) }
        if !ok.isEmpty { try await store.save(ok) }
    }

    private func allowed(_ type: HKSampleType) -> Bool {
        store.authorizationStatus(for: type) == .sharingAuthorized
    }

    /// An app can only delete what it wrote itself. Finding nothing to delete is reported as an error, so it's ignored.
    private func delete(_ id: String, from types: [HKSampleType]) async {
        let mine = HKQuery.predicateForObjects(withMetadataKey: Self.idKey, allowedValues: [id])
        for type in types where allowed(type) {
            _ = try? await store.deleteObjects(of: type, predicate: mine)
        }
    }

    // MARK: Plumbing

    private func run(_ call: CAPPluginCall, _ work: @escaping () async throws -> [String: Any]) {
        Task {
            do {
                call.resolve(try await work())
            } catch {
                call.reject(error.localizedDescription, nil, error)
            }
        }
    }

    private let lock = NSLock()
    private var last: Task<Void, Never>?

    /// Writes run one at a time, so saving then undoing (or tapping water three times) always ends up right.
    private func write(_ call: CAPPluginCall, _ work: @escaping () async throws -> Void) {
        lock.lock()
        defer { lock.unlock() }
        let before = last
        last = Task {
            await before?.value
            do {
                try await work()
                call.resolve()
            } catch {
                call.reject(error.localizedDescription, nil, error)
            }
        }
    }

    private func date(_ call: CAPPluginCall, _ field: String) -> Date? {
        call.getDouble(field).map { Date(timeIntervalSince1970: $0 / 1000) }
    }

    private static func millis(_ date: Date) -> Double {
        (date.timeIntervalSince1970 * 1000).rounded()
    }

    /// Health's export file only keeps whole seconds. Using the same ID stops a sync and an import from doubling up.
    private static func importId(_ date: Date) -> String {
        "hk:\(Int64(date.timeIntervalSince1970.rounded(.down)) * 1000)"
    }

    private static func key(_ date: Date) -> String {
        let parts = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    private static func name(_ type: HKWorkoutActivityType) -> String {
        switch type {
        case .walking: return "Walking"
        case .running: return "Running"
        case .cycling: return "Cycling"
        case .swimming: return "Swimming"
        case .hiking: return "Hiking"
        case .rowing: return "Rowing"
        case .elliptical: return "Elliptical"
        case .stairClimbing: return "Stair Climbing"
        case .stairs: return "Stairs"
        case .stepTraining: return "Step Training"
        case .traditionalStrengthTraining: return "Traditional Strength Training"
        case .functionalStrengthTraining: return "Functional Strength Training"
        case .coreTraining: return "Core Training"
        case .highIntensityIntervalTraining: return "High Intensity Interval Training"
        case .mixedCardio: return "Mixed Cardio"
        case .crossTraining: return "Cross Training"
        case .jumpRope: return "Jump Rope"
        case .yoga: return "Yoga"
        case .pilates: return "Pilates"
        case .flexibility: return "Flexibility"
        case .cooldown: return "Cooldown"
        case .boxing: return "Boxing"
        case .kickboxing: return "Kickboxing"
        case .martialArts: return "Martial Arts"
        case .climbing: return "Climbing"
        case .socialDance, .cardioDance: return "Dance"
        case .soccer: return "Soccer"
        case .basketball: return "Basketball"
        case .tennis: return "Tennis"
        case .badminton: return "Badminton"
        case .squash: return "Squash"
        case .golf: return "Golf"
        case .rugby: return "Rugby"
        case .cricket: return "Cricket"
        default: return "Workout"
        }
    }
}
