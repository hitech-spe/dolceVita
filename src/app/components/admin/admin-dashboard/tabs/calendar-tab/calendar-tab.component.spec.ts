import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CalendarTabComponent } from './calendar-tab.component';
import { RentalService } from '../../../../../services/rental.service';
import { LoadingService } from '../../../../../services/loading.service';
import { WarmupService } from '../../../../../services/warmup.service';
import { of, throwError } from 'rxjs';
import { Timestamp } from '@angular/fire/firestore';

describe('CalendarTabComponent', () => {
  let component: CalendarTabComponent;
  let fixture: ComponentFixture<CalendarTabComponent>;
  let mockRentalService: any;
  let mockLoadingService: any;
  let mockWarmupService: any;

  beforeEach(async () => {
    mockRentalService = {
      getVehicles: () => of([]),
      getCustomers: () => of([]),
      getCompanies: () => of([]),
      getMaintenances: () => of([]),
      getMaintenancePeriods: () => of([]),
      getTemporaryTransfers: () => of([]),
      getRentals: () => of([]),
      getNextContractNumber: jasmine.createSpy('getNextContractNumber').and.returnValue(of(731)),
      createRental: jasmine.createSpy('createRental').and.returnValue(Promise.resolve({ id: 'new-rent-id' })),
      updateRental: jasmine.createSpy('updateRental').and.returnValue(Promise.resolve()),
      addCustomer: jasmine.createSpy('addCustomer').and.returnValue(Promise.resolve({ id: 'quick-cust-id' })),
      calculateStatus: jasmine.createSpy('calculateStatus').and.returnValue('Prenotato'),
      createContract: jasmine.createSpy('createContract').and.returnValue(Promise.resolve({ contractNumber: '731', id: '731' })),
      downloadContractPdf: jasmine.createSpy('downloadContractPdf').and.returnValue(of(new Blob())),
      stipulateContractOnBackend: jasmine.createSpy('stipulateContractOnBackend').and.returnValue(of({ pdfBlob: new Blob(), contractNumber: '732' })),
      refreshCustomers: jasmine.createSpy('refreshCustomers').and.returnValue(Promise.resolve([])),
      upsertLocalCustomer: jasmine.createSpy('upsertLocalCustomer'),
      mapToCargosFormat: jasmine.createSpy('mapToCargosFormat').and.returnValue({})
    };

    mockLoadingService = {
      show: jasmine.createSpy('show'),
      hide: jasmine.createSpy('hide')
    };

    mockWarmupService = {
      pingBackend: jasmine.createSpy('pingBackend')
    };

    await TestBed.configureTestingModule({
      imports: [CalendarTabComponent],
      providers: [
        { provide: RentalService, useValue: mockRentalService },
        { provide: LoadingService, useValue: mockLoadingService },
        { provide: WarmupService, useValue: mockWarmupService }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(CalendarTabComponent);
    component = fixture.componentInstance;
    component.selectedLocation$ = of('All');
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should prioritize maintenance over rentals when they overlap', () => {
    const item = {
      vehicle: { id: 'v123', brand: 'Fiat', model: '500', plate: 'AB123CD', status: 'Attivo' },
      transfers: [],
      maintenances: [
        {
          id: 'm1',
          vehicleId: 'v123',
          startDate: Timestamp.fromDate(new Date('2026-09-22T00:00:00')),
          endDate: Timestamp.fromDate(new Date('2026-09-23T00:00:00')),
          notes: 'Routine maintenance'
        }
      ],
      rentals: [
        {
          id: 'r1',
          vehicleId: 'v123',
          customerName: 'Mario Rossi',
          startDate: Timestamp.fromDate(new Date('2026-09-20T00:00:00')),
          endDate: Timestamp.fromDate(new Date('2026-09-25T00:00:00')),
          status: 'In Corso'
        }
      ]
    };

    // Test non-overlapping day before maintenance
    const dayBefore = new Date('2026-09-21T12:00:00');
    let status = component.getDayStatus(item, dayBefore);
    expect(status.type).toBe('rental');
    expect(status.data.id).toBe('r1');

    // Test overlapping day during maintenance
    const dayDuring = new Date('2026-09-22T12:00:00');
    status = component.getDayStatus(item, dayDuring);
    expect(status.type).toBe('maintenance');
    expect(status.data.id).toBe('m1');

    // Test non-overlapping day after maintenance
    const dayAfter = new Date('2026-09-24T12:00:00');
    status = component.getDayStatus(item, dayAfter);
    expect(status.type).toBe('rental');
    expect(status.data.id).toBe('r1');
  });

  it('should format tooltip and labels correctly for reference/replacement rentals', () => {
    const origRental: any = {
      startDate: Timestamp.fromDate(new Date('2026-10-01T00:00:00')),
      endDate: Timestamp.fromDate(new Date('2026-10-05T00:00:00')),
      customerName: 'Mario Rossi',
      location: 'Mottola',
      status: 'Concluso',
      notes: 'Chiuso anticipatamente per sostituzione veicolo con RIF 100'
    };

    const tooltipOrig = component.getFormattedTooltip('rental', origRental);
    expect(tooltipOrig).toContain('[Concluso]');
    expect(tooltipOrig).toContain('Chiuso anticipatamente per sostituzione');

    const rifRental: any = {
      startDate: Timestamp.fromDate(new Date('2026-10-05T00:00:00')),
      endDate: Timestamp.fromDate(new Date('2026-10-10T00:00:00')),
      customerName: 'Mario Rossi',
      location: 'Mottola',
      startPeriod: 'Mat',
      endPeriod: 'Mat',
      status: 'In Corso',
      notes: 'Sostituzione veicolo per contratto RIF 100'
    };

    const labelStart = component.getRentalDayLabel(rifRental, new Date('2026-10-05T00:00:00'), [rifRental]);
    expect(labelStart).toBe('RIF');

    const tooltipRif = component.getFormattedTooltip('rental', rifRental);
    expect(tooltipRif).toContain('[In Corso]');
    expect(tooltipRif).toContain('Sostituzione veicolo per contratto RIF 100');
  });

  describe('Contract generation and atomic numbering', () => {
    beforeEach(() => {
      spyOn(window, 'alert').and.stub();
      spyOn(window, 'open').and.stub();
      spyOn(window.URL, 'createObjectURL').and.returnValue('blob:http://localhost/test');

      component.contractRental = {
        id: 'r1',
        vehicleId: 'v1',
        customerId: 'c1',
        customerName: 'Mario Rossi',
        location: 'Mottola',
        startDate: Timestamp.now(),
        endDate: Timestamp.now(),
        status: 'In Corso'
      };
      component.contractVehicle = {
        id: 'v1',
        brand: 'Fiat',
        model: 'Panda',
        plate: 'AA111BB',
        location: 'Mottola',
        category: 'A',
        status: 'Attivo'
      };
      component.contractCustomer = {
        id: 'c1',
        firstName: 'Mario',
        lastName: 'Rossi',
        phone: '123456789'
      };
      component.contractDetails = {
        contractNumber: '731',
        kmIncluded: 'Senza Limiti',
        timeOut: '10:00',
        timeIn: '18:00'
      };
      component.suggestedContractNumber = '731';
    });

    it('should automatically delegate contract stipulation to backend and assign atomic number', async () => {
      component.contractDetails.contractNumber = ''; // Nessun codice inserito a mano
      mockRentalService.stipulateContractOnBackend.and.returnValue(of({
        pdfBlob: new Blob(),
        contractNumber: '732'
      }));

      await component.generateContract();

      expect(mockRentalService.stipulateContractOnBackend).toHaveBeenCalledWith(
        jasmine.objectContaining({ contractNumber: '' })
      );
      expect(window.alert).toHaveBeenCalledWith(
        jasmine.stringMatching(/Contratto PDF generato con successo \(N\. 732\)/)
      );
      expect(component.isContractModalOpen).toBeFalse();
    });

    it('should use manual custom contract number when specified by user', async () => {
      component.contractDetails.contractNumber = '1850'; // Codice manuale
      mockRentalService.stipulateContractOnBackend.and.returnValue(of({
        pdfBlob: new Blob(),
        contractNumber: '1850'
      }));

      await component.generateContract();

      expect(mockRentalService.stipulateContractOnBackend).toHaveBeenCalledWith(
        jasmine.objectContaining({ contractNumber: '1850' })
      );
      expect(component.isContractModalOpen).toBeFalse();
    });

    it('should upsert local customer and trigger refreshCustomers when stipulate returns customerId', async () => {
      component.contractRental = { id: 'rent-1', customerId: '' } as any;
      component.contractVehicle = { id: 'v-1' } as any;
      component.contractCustomer = { id: '', firstName: 'Luigi', lastName: 'Bianchi' } as any;
      component.isQuickCustomer = true;
      component.quickCustomer = { firstName: 'Luigi', lastName: 'Bianchi', phone: '333' };

      mockRentalService.stipulateContractOnBackend.and.returnValue(of({
        pdfBlob: new Blob(),
        contractNumber: '1851',
        customerId: 'cust-new-id'
      }));

      await component.generateContract();

      expect(mockRentalService.upsertLocalCustomer).toHaveBeenCalledWith(
        jasmine.objectContaining({ id: 'cust-new-id', firstName: 'Luigi', lastName: 'Bianchi' })
      );
      expect(mockRentalService.refreshCustomers).toHaveBeenCalled();
    });

    it('should catch error and alert user when stipulateContractOnBackend fails', async () => {
      const serverError = new Error('Errore di connessione backend');
      mockRentalService.stipulateContractOnBackend.and.returnValue(throwError(() => serverError));

      await component.generateContract();

      expect(window.alert).toHaveBeenCalledWith(
        jasmine.stringMatching(/Errore durante la stipula del contratto sul server/)
      );
      expect(component.isGeneratingContract).toBeFalse();
      expect(mockLoadingService.hide).toHaveBeenCalled();
    });

    it('should trigger backend warmup ping when opening contract modal', () => {
      const dummyRental: any = { id: 'rent-99', vehicleId: 'v1', customerId: 'c1' };
      component.openContractModal(dummyRental);
      expect(mockWarmupService.pingBackend).toHaveBeenCalled();
      expect(component.isContractModalOpen).toBeTrue();
    });

    it('should alert and return null if vehicleId is missing when calling saveRentalSilent', async () => {
      component.newRental = { vehicleId: '', startDate: '2026-10-06', customerId: 'c1' };

      const result = await component.saveRentalSilent();
      expect(result).toBeNull();
      expect(window.alert).toHaveBeenCalledWith(jasmine.stringMatching(/Seleziona un veicolo/));
    });

    it('should alert and return null if customerId is missing when calling saveRentalSilent without quickCustomer', async () => {
      component.newRental = { vehicleId: 'v1', startDate: '2026-10-06', customerId: '' };
      component.isQuickCustomer = false;

      const result = await component.saveRentalSilent();
      expect(result).toBeNull();
      expect(window.alert).toHaveBeenCalledWith(jasmine.stringMatching(/Seleziona un cliente esistente/));
    });

    it('should prepare rental draft and open contract modal immediately in saveAndStipulateContract', async () => {
      component.newRental = { vehicleId: 'v1', startDate: '2026-10-06', customerId: 'c1', location: 'Mottola' };
      component.availableCustomers = [{ id: 'c1', firstName: 'Mario', lastName: 'Rossi' }];
      component.availableVehicles = [{ id: 'v1', brand: 'Fiat', model: 'Panda', plate: 'AA111BB' } as any];
      component.isRentalModalOpen = true;

      spyOn(component, 'openContractModal').and.callThrough();

      await component.saveAndStipulateContract();

      expect(component.openContractModal).toHaveBeenCalled();
      expect(component.isContractModalOpen).toBeTrue();
      expect(component.isRentalModalOpen).toBeFalse();
      expect(component.contractRental?.vehicleId).toBe('v1');
    });

    it('should send rentalData to backend when contractRental has no id yet', async () => {
      component.contractRental = { vehicleId: 'v1', customerId: 'c1', startDate: '2026-10-06' } as any;
      component.contractVehicle = { id: 'v1', brand: 'Fiat', model: 'Panda', plate: 'AA111BB' } as any;
      component.contractCustomer = { id: 'c1', firstName: 'Mario', lastName: 'Rossi' };
      component.contractDetails = { contractNumber: '' };

      mockRentalService.stipulateContractOnBackend.and.returnValue(of({
        pdfBlob: new Blob(),
        contractNumber: '733'
      }));

      await component.generateContract();

      expect(mockRentalService.stipulateContractOnBackend).toHaveBeenCalledWith(
        jasmine.objectContaining({
          rentalId: '',
          rentalData: jasmine.objectContaining({ vehicleId: 'v1' })
        })
      );
    });

    it('should handle quickCustomer creation in memory and immediately open the contract modal', async () => {
      component.newRental = { vehicleId: 'v1', startDate: '2026-10-06', location: 'Mottola' };
      component.isQuickCustomer = true;
      component.quickCustomer = { firstName: 'Giuseppe', lastName: 'Verdi', phone: '1234567890', address: 'Via Roma 1' };
      component.availableCustomers = [];
      component.availableVehicles = [{ id: 'v1', brand: 'Fiat', model: 'Panda', plate: 'AA111BB' } as any];

      await component.saveAndStipulateContract();

      expect(component.availableCustomers.length).toBeGreaterThan(0);
      expect(component.contractCustomer?.firstName).toBe('Giuseppe');
      expect(component.isContractModalOpen).toBeTrue();
      expect(component.contractDetails.mainDriverId).toBe('');
    });

    it('should include driver details in customerUpdates when stipulating with a new quick customer', async () => {
      component.newRental = { vehicleId: 'v1', startDate: '2026-10-06', location: 'Mottola' };
      component.isQuickCustomer = true;
      component.quickCustomer = { firstName: 'Mario', lastName: 'Rossi', phone: '3331234567', address: 'Via Roma 10' };
      component.availableVehicles = [{ id: 'v1', brand: 'Fiat', model: 'Panda', plate: 'AA111BB' } as any];

      await component.saveAndStipulateContract();
      expect(component.isContractModalOpen).toBeTrue();

      component.contractDetails.driverBirthPlace = 'Mottola (TA)';
      component.contractDetails.driverBirthDate = '1985-05-12';
      component.contractDetails.driverLicenseNumber = 'U1234567X';
      component.contractDetails.kmIncluded = 'Senza Limiti';
      component.contractDetails.timeOut = '10:00';
      component.contractDetails.timeIn = '10:00';

      mockRentalService.stipulateContractOnBackend.and.returnValue(of({
        pdfBlob: new Blob(['pdf']),
        contractNumber: '1855',
        customerId: 'cust-created-123'
      }));

      await component.generateContract();

      expect(mockRentalService.stipulateContractOnBackend).toHaveBeenCalledWith(
        jasmine.objectContaining({
          customerUpdates: jasmine.objectContaining({
            firstName: 'Mario',
            lastName: 'Rossi',
            birthPlace: 'Mottola (TA)',
            birthDate: '1985-05-12',
            licenseNumber: 'U1234567X'
          })
        })
      );
      expect(component.availableCustomers.find(c => c.id === 'cust-created-123')).toBeDefined();
    });

    it('should calculate exactly 7 days between Oct 20 and Oct 27 during daylight saving time change', () => {
      const d1 = new Date(2026, 9, 20, 12, 0, 0);
      const d2 = new Date(2026, 9, 27, 12, 0, 0);
      const days = component.calculateRentalDays(d1, d2);
      expect(days).toBe(7);

      // Same day returns 1
      expect(component.calculateRentalDays(d1, d1)).toBe(1);

      // String format
      expect(component.calculateRentalDays('2026-10-20', '2026-10-27')).toBe(7);
    });

    it('should NOT inherit previous driver phone when changing driver to one without phone', () => {
      component.availableCustomers = [
        { id: 'driver-1', firstName: 'Mario', lastName: 'Rossi', phone: '3401122334', address: 'Via Roma 1' },
        { id: 'driver-2', firstName: 'Luigi', lastName: 'Verdi', phone: '', address: 'Via Milano 2' }
      ];

      component.contractDetails = { mainDriverId: 'driver-1', driverPhone: '3401122334' };
      component.onMainDriverChange();
      expect(component.contractDetails.driverPhone).toBe('3401122334');

      // Change to driver-2 who has no phone
      component.contractDetails.mainDriverId = 'driver-2';
      component.onMainDriverChange();
      expect(component.contractDetails.driverPhone).toBe('');
      expect(component.contractDetails.driverAddress).toBe('Via Milano 2');
    });

    it('should sanitize mock phone +393331234567 to empty string in onMainDriverChange', () => {
      component.availableCustomers = [
        { id: 'driver-mock', firstName: 'Test', lastName: 'Mock', phone: '+393331234567' }
      ];

      component.contractDetails = { mainDriverId: 'driver-mock' };
      component.onMainDriverChange();
      expect(component.contractDetails.driverPhone).toBe('');
    });
  });
});
