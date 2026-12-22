import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name:{type:String,required:true,trim:true},
  email:{type:String,required:true,unique:true,lowercase:true,trim:true},
  phone:{type:String,default:''},
  passwordHash:{type:String,required:true},
  role:{type:String,enum:['customer','owner','driver'],default:'customer'},
  active:{type:Boolean,default:true}
},{timestamps:true});

const vehicleSchema = new mongoose.Schema({
  name:{type:String,required:true,trim:true},
  category:{type:String,enum:['Mobil','Minibus Short','Minibus Long','Bus'],required:true},
  plateNumber:{type:String,required:true,unique:true,trim:true},
  capacity:{type:Number,required:true,min:1},
  description:{type:String,default:''},
  imageUrl:{type:String,default:''},
  pricePerDay:{type:Number,default:0,min:0},
  pricePerSeat:{type:Number,default:0,min:0},
  active:{type:Boolean,default:true}
},{timestamps:true});

const bookingSchema = new mongoose.Schema({
  code:{type:String,unique:true},
  customer:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},
  vehicle:{type:mongoose.Schema.Types.ObjectId,ref:'Vehicle',required:true},
  driver:{type:mongoose.Schema.Types.ObjectId,ref:'User',default:null},
  serviceType:{type:String,enum:['rental','travel'],required:true},
  startDate:{type:Date,required:true},
  endDate:{type:Date,required:true},
  pickup:{type:String,required:true},
  destination:{type:String,required:true},
  contactPhone:{type:String,default:''},
  passengerCount:{type:Number,required:true,min:1},
  seats:{type:Number,default:0},
  customerNote:{type:String,default:''},
  totalPrice:{type:Number,default:0},
  status:{type:String,enum:['pending','confirmed','rejected','completed','cancelled'],default:'pending'},
  paymentMethod:{type:String,enum:['whatsapp','manual'],default:'whatsapp'},
  paymentStatus:{type:String,enum:['unpaid','pending','dp_paid','partially_paid','paid','failed','refunded'],default:'unpaid'},
  amountPaid:{type:Number,default:0,min:0},
  paymentNote:{type:String,default:''},
  paidAt:{type:Date,default:null},
  dpPercent:{type:Number,default:30,min:1,max:100},
  dpAmount:{type:Number,default:0,min:0},
  remainingAmount:{type:Number,default:0,min:0},
  midtransOrderId:{type:String,default:'',index:true},
  midtransTransactionId:{type:String,default:''},
  midtransPaymentType:{type:String,default:''},
  midtransTransactionStatus:{type:String,default:''},
  midtransSnapToken:{type:String,default:''},
  midtransRedirectUrl:{type:String,default:''},
  dpPaidAt:{type:Date,default:null},
  ownerNote:{type:String,default:''}
},{timestamps:true});
bookingSchema.index({vehicle:1,startDate:1,endDate:1,status:1});
bookingSchema.index({driver:1,startDate:1,endDate:1,status:1});

export const User=mongoose.model('User',userSchema);
export const Vehicle=mongoose.model('Vehicle',vehicleSchema);
export const Booking=mongoose.model('Booking',bookingSchema);
