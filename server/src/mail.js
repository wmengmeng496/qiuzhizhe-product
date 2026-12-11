import nodemailer from 'nodemailer';
import { config } from './config.js';
import { ApiError } from './errors.js';
let transport;
function getTransport(){if(!config.mail.host||!config.mail.user||!config.mail.password||!config.mail.from)throw new ApiError(503,'邮件服务尚未配置，请联系管理员');if(!transport)transport=nodemailer.createTransport({host:config.mail.host,port:config.mail.port,secure:config.mail.secure,auth:{user:config.mail.user,pass:config.mail.password},disableFileAccess:true,disableUrlAccess:true});return transport;}
export async function sendVerificationEmail({email,code,purpose}){const normalized=String(email||'').trim().toLowerCase();if(normalized.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized))throw new ApiError(400,'请输入有效的邮箱地址');if(!/^\d{6}$/.test(String(code||'')))throw new ApiError(500,'验证码生成失败');const label={login:'登录',register:'注册',reset:'重置密码',bind:'绑定邮箱'}[purpose]||'身份验证';await getTransport().sendMail({from:config.mail.from,to:normalized,subject:'职引简历'+label+'验证码',text:'你的验证码是 '+code+'，5 分钟内有效。请勿向任何人泄露此验证码。',html:'<p>你的验证码是 <strong>'+code+'</strong>，5 分钟内有效。</p><p>请勿向任何人泄露此验证码。</p>'});}
