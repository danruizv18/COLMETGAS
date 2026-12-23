'use client'

import { useEffect, useMemo, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type DaneMunicipio = {
  departamento: string
  municipio: string
}

type CityOption = {
  city: string
  department: string
}

const COLOMBIA_DATA: Record<string, string[]> = {
  Amazonas: ['Leticia', 'Puerto Nariño'],
  Antioquia: [
    'Medellín', 'Bello', 'Itagüí', 'Envigado', 'Rionegro', 'Apartadó', 'Turbo',
    'Sabaneta', 'La Estrella', 'Copacabana', 'Girardota', 'Caldas', 'Caucasia',
    'Marinilla', 'La Ceja', 'El Carmen de Viboral', 'Santa Fe de Antioquia',
  ],
  Arauca: ['Arauca', 'Arauquita', 'Saravena', 'Tame', 'Fortul'],
  Atlántico: [
    'Barranquilla', 'Soledad', 'Malambo', 'Sabanalarga', 'Puerto Colombia',
    'Baranoa', 'Galapa', 'Santo Tomás',
  ],
  'Bogotá, D.C.': ['Bogotá, D.C.'],
  Bolívar: [
    'Cartagena', 'Magangué', 'Turbaco', 'Arjona', 'El Carmen de Bolívar',
    'Mompós', 'San Juan Nepomuceno',
  ],
  Boyacá: [
    'Tunja', 'Duitama', 'Sogamoso', 'Chiquinquirá', 'Paipa', 'Puerto Boyacá',
    'Villa de Leyva', 'Moniquirá', 'Garagoa', 'Samacá',
  ],
  Caldas: [
    'Manizales', 'La Dorada', 'Chinchiná', 'Villamaría', 'Riosucio',
    'Anserma', 'Aguadas', 'Supía',
  ],
  Caquetá: ['Florencia', 'San Vicente del Caguán', 'Puerto Rico', 'El Doncello'],
  Casanare: ['Yopal', 'Aguazul', 'Villanueva', 'Tauramena', 'Paz de Ariporo', 'Monterrey'],
  Cauca: [
    'Popayán', 'Santander de Quilichao', 'Puerto Tejada', 'Patía', 'Piendamó',
    'Miranda', 'Guapi',
  ],
  Cesar: [
    'Valledupar', 'Aguachica', 'Agustín Codazzi', 'Bosconia', 'Curumaní',
    'La Jagua de Ibirico', 'San Alberto',
  ],
  Chocó: ['Quibdó', 'Istmina', 'Tadó', 'Condoto', 'Bahía Solano', 'Acandí'],
  Córdoba: [
    'Montería', 'Lorica', 'Cereté', 'Sahagún', 'Montelíbano', 'Planeta Rica',
    'Tierralta', 'Ciénaga de Oro',
  ],
  Cundinamarca: [
    'Facatativá', 'Soacha', 'Zipaquirá', 'Chía', 'Mosquera', 'Madrid', 'Funza',
    'Fusagasugá', 'Girardot', 'Cajicá', 'Cota', 'Tocancipá', 'Sopó',
    'La Calera', 'Villeta', 'Ubaté', 'Zarzal', 'Guaduas', 'Pacho', 'Sibaté',
    'Tabio', 'Tenjo', 'El Rosal', 'Bojacá', 'Subachoque', 'Gachancipá',
  ],
  Guainía: ['Inírida'],
  Guaviare: ['San José del Guaviare', 'El Retorno', 'Calamar'],
  Huila: ['Neiva', 'Pitalito', 'Garzón', 'La Plata', 'Campoalegre', 'San Agustín'],
  'La Guajira': ['Riohacha', 'Maicao', 'Uribia', 'Fonseca', 'San Juan del Cesar', 'Villanueva'],
  Magdalena: ['Santa Marta', 'Ciénaga', 'Fundación', 'El Banco', 'Plato', 'Aracataca'],
  Meta: ['Villavicencio', 'Acacías', 'Granada', 'Puerto López', 'Puerto Gaitán', 'Cumaral'],
  Nariño: ['Pasto', 'Tumaco', 'Ipiales', 'Túquerres', 'Samaniego', 'La Unión'],
  'Norte de Santander': [
    'Cúcuta', 'Ocaña', 'Villa del Rosario', 'Los Patios', 'Pamplona', 'Tibú',
  ],
  Putumayo: ['Mocoa', 'Puerto Asís', 'Orito', 'Valle del Guamuez', 'Sibundoy'],
  Quindío: ['Armenia', 'Calarcá', 'Montenegro', 'Quimbaya', 'La Tebaida', 'Circasia'],
  Risaralda: ['Pereira', 'Dosquebradas', 'Santa Rosa de Cabal', 'La Virginia', 'Belén de Umbría'],
  'San Andrés y Providencia': ['San Andrés', 'Providencia'],
  Santander: [
    'Bucaramanga', 'Floridablanca', 'Girón', 'Piedecuesta', 'Barrancabermeja',
    'San Gil', 'Socorro', 'Barbosa', 'Lebrija',
  ],
  Sucre: ['Sincelejo', 'Corozal', 'San Marcos', 'Tolú', 'Sampués', 'Sincé'],
  Tolima: ['Ibagué', 'Espinal', 'Melgar', 'Honda', 'Mariquita', 'Líbano', 'Chaparral', 'Flandes'],
  'Valle del Cauca': [
    'Cali', 'Palmira', 'Buenaventura', 'Tuluá', 'Buga', 'Cartago', 'Yumbo',
    'Jamundí', 'Candelaria', 'Florida', 'Pradera', 'Zarzal',
  ],
  Vaupés: ['Mitú'],
  Vichada: ['Puerto Carreño', 'Cumaribo', 'La Primavera'],
}

const DEPARTMENTS = Object.keys(COLOMBIA_DATA)

const API_URL =
  'https://www.datos.gov.co/resource/xdk5-pm3f.json?$limit=1500&$select=departamento,municipio'

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function CityDepartmentFields({
  defaultCity = '',
  defaultDepartment = '',
  errors,
}: {
  defaultCity?: string
  defaultDepartment?: string
  errors?: Record<string, string[]>
}) {
  const [department, setDepartment] = useState(defaultDepartment)
  const [city, setCity] = useState(defaultCity)

  const [showDeptList, setShowDeptList] = useState(false)
  const [showCityList, setShowCityList] = useState(false)

  const [extraMunicipalities, setExtraMunicipalities] = useState<DaneMunicipio[]>([])

  useEffect(() => {
    let active = true
    fetch(API_URL)
      .then((res) => (res.ok ? res.json() : []))
      .then((data: DaneMunicipio[]) => {
        if (active && Array.isArray(data)) {
          setExtraMunicipalities(data)
        }
      })
      .catch(() => {
        // Mantiene la lista local si falla la red externa
      })
    return () => {
      active = false
    }
  }, [])

  // Catálogo unificado de pares { city, department }
  const allCityOptions = useMemo<CityOption[]>(() => {
    const map = new Map<string, CityOption>()

    for (const [deptName, cities] of Object.entries(COLOMBIA_DATA)) {
      for (const mun of cities) {
        const key = `${normalizeText(mun)}|${normalizeText(deptName)}`
        if (!map.has(key)) {
          map.set(key, { city: mun, department: deptName })
        }
      }
    }

    for (const m of extraMunicipalities) {
      if (!m?.municipio || !m?.departamento) continue
      const mun = m.municipio.trim()
      const dept = m.departamento.trim()
      const key = `${normalizeText(mun)}|${normalizeText(dept)}`
      if (!map.has(key)) {
        map.set(key, { city: mun, department: dept })
      }
    }

    return Array.from(map.values()).sort((a, b) => a.city.localeCompare(b.city, 'es'))
  }, [extraMunicipalities])

  const filteredDepartments = useMemo(() => {
    const q = normalizeText(department)
    if (!q) return DEPARTMENTS
    return DEPARTMENTS.filter((d) => normalizeText(d).includes(q))
  }, [department])

  const filteredCities = useMemo(() => {
    const qDept = normalizeText(department)
    const qCity = normalizeText(city)

    const byDept = qDept
      ? allCityOptions.filter(
          (item) =>
            normalizeText(item.department).includes(qDept) ||
            qDept.includes(normalizeText(item.department)),
        )
      : allCityOptions

    if (!qCity) return byDept.slice(0, 60)
    return byDept.filter((item) => normalizeText(item.city).includes(qCity)).slice(0, 60)
  }, [allCityOptions, department, city])

  function handleSelectCity(option: CityOption) {
    setCity(option.city)
    setDepartment(option.department)
    setShowCityList(false)
    setShowDeptList(false)
  }

  function handleCityInputChange(value: string) {
    setCity(value)
    setShowCityList(true)

    const normalized = normalizeText(value)
    if (!normalized) return

    const exactMatch = allCityOptions.find((item) => normalizeText(item.city) === normalized)
    if (exactMatch) {
      setDepartment(exactMatch.department)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {/* DEPARTAMENTO */}
      <div className="relative grid gap-1.5">
        <Label htmlFor="department">Departamento *</Label>
        <Input
          id="department"
          name="department"
          type="text"
          autoComplete="off"
          required
          value={department}
          onFocus={() => setShowDeptList(true)}
          onBlur={() => setTimeout(() => setShowDeptList(false), 180)}
          onChange={(e) => {
            setDepartment(e.target.value)
            setCity('')
            setShowDeptList(true)
          }}
          placeholder="Escribe o elige departamento..."
        />
        {showDeptList && (
          <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-56 overflow-y-auto rounded-md border bg-white text-zinc-900 shadow-lg dark:bg-zinc-900 dark:text-zinc-100">
            {filteredDepartments.length > 0 ? (
              filteredDepartments.map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    setDepartment(dept)
                    setCity('')
                    setShowDeptList(false)
                  }}
                  className="flex w-full px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  {dept}
                </button>
              ))
            ) : (
              <p className="px-3 py-2 text-xs text-zinc-500">No se encontraron departamentos</p>
            )}
          </div>
        )}
        {errors?.department?.[0] && (
          <p className="text-xs text-destructive">{errors.department[0]}</p>
        )}
      </div>

      {/* CIUDAD / MUNICIPIO */}
      <div className="relative grid gap-1.5">
        <Label htmlFor="city">Ciudad / Municipio *</Label>
        <Input
          id="city"
          name="city"
          type="text"
          autoComplete="off"
          required
          value={city}
          onFocus={() => setShowCityList(true)}
          onBlur={() => setTimeout(() => setShowCityList(false), 180)}
          onChange={(e) => handleCityInputChange(e.target.value)}
          placeholder="Escribe o elige ciudad..."
        />
        {showCityList && (
          <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-56 overflow-y-auto rounded-md border bg-white text-zinc-900 shadow-lg dark:bg-zinc-900 dark:text-zinc-100">
            {filteredCities.length > 0 ? (
              filteredCities.map((item) => (
                <button
                  key={`${item.city}-${item.department}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    handleSelectCity(item)
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <span>{item.city}</span>
                  <span className="text-xs text-zinc-500">{item.department}</span>
                </button>
              ))
            ) : (
              <p className="px-3 py-2 text-xs text-zinc-500">No se encontraron ciudades</p>
            )}
          </div>
        )}
        {errors?.city?.[0] && (
          <p className="text-xs text-destructive">{errors.city[0]}</p>
        )}
      </div>
    </div>
  )
}
