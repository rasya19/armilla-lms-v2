import { useEffect, useState } from "react";
import { fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";

export type RegionOption = {
  id: string;
  name: string;
};

export type RegionSelection = {
  provinceId: string;
  provinceName: string;
  regencyId: string;
  regencyName: string;
  districtId: string;
  districtName: string;
};

export const EMPTY_REGION_SELECTION: RegionSelection = {
  provinceId: "",
  provinceName: "",
  regencyId: "",
  regencyName: "",
  districtId: "",
  districtName: "",
};

export function formatRegionSummary(region: RegionSelection): string {
  return [region.districtName, region.regencyName, region.provinceName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");
}

function parseRegionPayload(body: unknown): RegionOption[] {
  if (!body || typeof body !== "object" || !("data" in body)) return [];
  const raw = (body as { data?: unknown }).data;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is RegionOption =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof (item as RegionOption).id === "string" &&
      typeof (item as RegionOption).name === "string",
  );
}

export function RegionCascadeSelect({
  value,
  onChange,
  disabled = false,
  required = false,
  compact = false,
  selectClassName,
  labelClassName = "block text-sm font-semibold",
}: {
  value: RegionSelection;
  onChange: (next: RegionSelection) => void;
  disabled?: boolean;
  required?: boolean;
  compact?: boolean;
  selectClassName: string;
  labelClassName?: string;
}) {
  const [provinces, setProvinces] = useState<RegionOption[]>([]);
  const [regencies, setRegencies] = useState<RegionOption[]>([]);
  const [districts, setDistricts] = useState<RegionOption[]>([]);
  const [loadingProvinces, setLoadingProvinces] = useState(true);
  const [loadingRegencies, setLoadingRegencies] = useState(false);
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingProvinces(true);
    setLoadError("");
    fetchWithTimeout("/api/wilayah/provinces", {
      signal: controller.signal,
      cache: retryTick > 0 ? "no-store" : "default",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Daftar provinsi belum dapat dimuat.");
        const body: unknown = await res.json();
        const list = parseRegionPayload(body);
        if (!controller.signal.aborted) {
          setProvinces(list);
          if (list.length === 0) setLoadError("Daftar wilayah dari siput.id sedang tidak tersedia.");
        }
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal)) {
          setLoadError("Daftar provinsi belum dapat dimuat dari siput.id.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingProvinces(false);
      });
    return () => controller.abort();
  }, [retryTick]);

  useEffect(() => {
    if (!value.provinceId) {
      setRegencies([]);
      setDistricts([]);
      return;
    }
    const controller = new AbortController();
    setLoadingRegencies(true);
    fetchWithTimeout(`/api/wilayah/regencies?provinceId=${encodeURIComponent(value.provinceId)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Daftar kabupaten/kota belum dapat dimuat.");
        const body: unknown = await res.json();
        if (!controller.signal.aborted) setRegencies(parseRegionPayload(body));
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal)) {
          setRegencies([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingRegencies(false);
      });
    return () => controller.abort();
  }, [value.provinceId]);

  useEffect(() => {
    if (!value.regencyId) {
      setDistricts([]);
      return;
    }
    const controller = new AbortController();
    setLoadingDistricts(true);
    fetchWithTimeout(`/api/wilayah/districts?regencyId=${encodeURIComponent(value.regencyId)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Daftar kecamatan belum dapat dimuat.");
        const body: unknown = await res.json();
        if (!controller.signal.aborted) setDistricts(parseRegionPayload(body));
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal)) {
          setDistricts([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDistricts(false);
      });
    return () => controller.abort();
  }, [value.regencyId]);

  function handleProvinceChange(nextProvinceId: string) {
    const matched = provinces.find((item) => item.id === nextProvinceId);
    onChange({
      provinceId: nextProvinceId,
      provinceName: matched?.name ?? "",
      regencyId: "",
      regencyName: "",
      districtId: "",
      districtName: "",
    });
  }

  function handleRegencyChange(nextRegencyId: string) {
    const matched = regencies.find((item) => item.id === nextRegencyId);
    onChange({
      ...value,
      regencyId: nextRegencyId,
      regencyName: matched?.name ?? "",
      districtId: "",
      districtName: "",
    });
  }

  function handleDistrictChange(nextDistrictId: string) {
    const matched = districts.find((item) => item.id === nextDistrictId);
    onChange({
      ...value,
      districtId: nextDistrictId,
      districtName: matched?.name ?? "",
    });
  }

  return (
    <div className={compact ? "space-y-2.5" : "space-y-3"}>
      <div className={compact ? "grid gap-2.5 sm:grid-cols-3" : "grid gap-3 sm:grid-cols-3"}>
        <label className={labelClassName}>
          Provinsi
          <select
            className={selectClassName}
            required={required}
            disabled={disabled || loadingProvinces}
            value={value.provinceId}
            onChange={(event) => handleProvinceChange(event.target.value)}
          >
            <option value="">
              {loadingProvinces ? "Memuat provinsi..." : "Pilih Provinsi"}
            </option>
            {provinces.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        <label className={labelClassName}>
          Kabupaten / Kota
          <select
            className={selectClassName}
            required={required && Boolean(value.provinceId)}
            disabled={disabled || !value.provinceId || loadingRegencies}
            value={value.regencyId}
            onChange={(event) => handleRegencyChange(event.target.value)}
          >
            <option value="">
              {!value.provinceId
                ? "Pilih provinsi dulu"
                : loadingRegencies
                  ? "Memuat kab/kota..."
                  : "Pilih Kabupaten/Kota"}
            </option>
            {regencies.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        <label className={labelClassName}>
          Kecamatan
          <select
            className={selectClassName}
            required={required && Boolean(value.regencyId)}
            disabled={disabled || !value.regencyId || loadingDistricts}
            value={value.districtId}
            onChange={(event) => handleDistrictChange(event.target.value)}
          >
            <option value="">
              {!value.regencyId
                ? "Pilih kab/kota dulu"
                : loadingDistricts
                  ? "Memuat kecamatan..."
                  : "Pilih Kecamatan"}
            </option>
            {districts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="font-bold underline hover:text-amber-950"
          >
            Muat ulang wilayah
          </button>
        </div>
      )}
    </div>
  );
}
